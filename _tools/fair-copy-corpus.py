"""Rebuilds Fair Copy's test corpus (_tests/corpus/) from open-source repositories, at pinned commits.

usage, from the repository root:
    python3 -I _tools/fair-copy-corpus.py <new folder>

It writes the corpus files and each source's license into the new folder, which must not exist yet. Compare it
with _tests/corpus/, then move the files across. known-gaps.json and SOURCES.md aren't written: update them by
hand, along with SOURCES.md's commits if you change them here.

- JSON files are copied byte for byte: some of JSONTestSuite's tests are about encodings.
- Everything else is decoded (UTF-8, UTF-16 with a byte-order mark, or else Windows-1252), given LF line
  endings, and written as UTF-8, as a pasted text box would give it to Fair Copy.
- MDX comes from two places: the example blocks in Microsoft's MDX reference (each fenced block under an
  "Example" heading that looks like MDX), and the calculation script inside the Wide World Importers cube.
Nothing downloaded is run. Uses GitHub's API without signing in, which allows 60 requests an hour; this makes 9.
"""
import json, re, sys, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

# repo, commit, folder in the repo, files to take (regex on the path below the folder), files to leave out,
# license file, folder in the corpus
SOURCES = [
    ('nst/JSONTestSuite', '1ef36fa01286573e846ac449e8683f8833c5b26a', 'test_parsing/', r'^[yni]_.*\.json$', None,
     'LICENSE', 'json/JSONTestSuite'),
    # Its error tests are deliberately invalid T-SQL, and GetTokenTypesTests stops mid-statement.
    ('microsoft/SqlScriptDOM', '3ea69b6fc1ed76b63eca6df868f3d1347b92e9fb', 'Test/SqlDom/TestScripts/', r'^[^/]+\.sql$',
     r'(ErrorTests|FailureTests|GetTokenTypesTests)\.sql$', 'LICENSE', 'tsql/SqlScriptDOM'),
    ('olahallengren/sql-server-maintenance-solution', '2e384cf8e142fc4fa6fdcb70ed80ffb3210ffb6b', '',
     r'^(CommandLog|Queue|QueueDatabase|CommandExecute|DatabaseIntegrityCheck)\.sql$', None, 'LICENSE', 'tsql/ola-hallengren'),
    ('BrentOzarULTD/SQL-Server-First-Responder-Kit', '8405c6dd76fb4c02df807cdfa06156ccbbd7ebde', '',
     r'^(sp_ineachdb|sp_BlitzAnalysis|sp_kill|sp_BlitzWho)\.sql$', None, 'LICENSE.md', 'tsql/first-responder-kit'),
    ('GoogleCloudPlatform/bigquery-utils', 'd5bde4fb0d2dbfa0477f1f2a6d87edda65bb7907', '', r'\.sql$', None,
     'LICENSE', 'bigquery/bigquery-utils'),
    ('microsoft/DataConnectors', 'c7b9d81d0d1a62b5f5486f63087c8587e2ca0160', '', r'\.pq$', None,
     'LICENSE', 'm/DataConnectors'),
]
DOCS = ('MicrosoftDocs/sql-docs', 'ec5c1800da9b33e6198052f756a7666e4813c245', 'docs/mdx/', 'LICENSE-CODE', 'mdx/sql-docs')
CUBE = ('microsoft/sql-server-samples', '26dc1258b431470f515775b8c98ae77e1d66e39a',
        'samples/databases/wide-world-importers/wwi-ssasmd/wwi-ssasmd/Wide World Importers.cube', 'license.txt',
        'mdx/wide-world-importers')
LOOKS_LIKE_MDX = re.compile(r'\]\.\[|\b(SELECT|WITH|MEMBER|CREATE|SCOPE|FROM)\b', re.I)


def get(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'fair-copy-corpus', 'Accept': 'application/vnd.github+json'})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def raw(repo, sha, path):
    return get(f'https://raw.githubusercontent.com/{repo}/{sha}/' + urllib.parse.quote(path))


def tree(repo, sha):
    data = json.loads(get(f'https://api.github.com/repos/{repo}/git/trees/{sha}?recursive=1'))
    if data.get('truncated'):
        sys.exit(f'{repo}: the file list came back truncated')
    return [x['path'] for x in data['tree'] if x['type'] == 'blob']


def text(data):
    if data.startswith((b'\xff\xfe', b'\xfe\xff')):
        s = data.decode('utf-16')
    else:
        try:
            s = data.decode('utf-8-sig')
        except UnicodeDecodeError:
            s = data.decode('cp1252')
    return s.replace('\r\n', '\n').replace('\r', '\n')


def write(path, data, exact):
    path.parent.mkdir(parents=True, exist_ok=True)
    if exact:
        path.write_bytes(data)
    else:
        path.write_text(text(data), encoding='utf-8', newline='\n')


def main(out):
    if out.exists():
        sys.exit(f'{out} already exists')
    jobs = []
    for repo, sha, folder, take, leave, license, dest in SOURCES:
        for path in tree(repo, sha):
            rel = path[len(folder):] if path.startswith(folder) else None
            if rel is not None and re.search(take, rel) and not (leave and re.search(leave, rel)):
                jobs.append((repo, sha, path, out / dest / rel, dest.startswith('json/')))
        jobs.append((repo, sha, license, out / dest / license, True))
    with ThreadPoolExecutor(8) as pool:
        for job, data in zip(jobs, pool.map(lambda j: raw(j[0], j[1], j[2]), jobs)):
            write(job[3], data, job[4])

    repo, sha, folder, license, dest = DOCS
    pages = [p for p in tree(repo, sha) if p.startswith(folder) and p.endswith('.md')]
    with ThreadPoolExecutor(8) as pool:
        contents = list(pool.map(lambda p: raw(repo, sha, p), pages))
    blocks = 0
    for page, content in sorted(zip(pages, contents)):
        examples, block, n = False, None, 0
        for line in content.decode('utf-8').splitlines():
            if block is None and re.match(r'^#{2,4} ', line):
                examples = bool(re.search(r'example', line, re.I))
            elif line.strip().startswith('```'):
                if block is None:
                    block = []
                    continue
                code = '\n'.join(l.rstrip() for l in block).strip('\n')
                if examples and LOOKS_LIKE_MDX.search(code):
                    n += 1
                    blocks += 1
                    write(out / dest / f'{Path(page).stem}-{n}.mdx', (code + '\n').encode('utf-8'), False)
                block = None
            elif block is not None:
                block.append(line)
    write(out / dest / license, raw(repo, sha, license), True)

    repo, sha, path, license, dest = CUBE
    root = ET.fromstring(raw(repo, sha, path))
    script = next(el.text for el in root.iter() if el.tag.split('}')[-1] == 'Text' and el.text)
    write(out / dest / 'calculation-script.mdx', script.encode('utf-8'), False)
    write(out / dest / license, raw(repo, sha, license), True)
    print(f'{len(jobs)} files, {blocks} MDX examples from the docs, and the cube script, in {out}')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(Path(sys.argv[1]))
