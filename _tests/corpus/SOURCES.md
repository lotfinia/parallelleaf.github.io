# Fair Copy's test corpus

Real code from open-source projects, for `_tests/fair-copy-corpus.test.mjs`. Each file comes from the repository and commit below, and each folder keeps that project's license file. `_tests/` isn't published, so none of this reaches the site.

`_tools/fair-copy-corpus.py` rebuilds every file here from these commits, except this file and `known-gaps.json`. To update a source, change its commit in the script, rebuild into a new folder, compare, and move the files across. Then update the table below and `known-gaps.json`.

| Folder | From | Commit | License | Files |
|---|---|---|---|---|
| `json/JSONTestSuite/` | [nst/JSONTestSuite](https://github.com/nst/JSONTestSuite), `test_parsing/` | `1ef36fa` | MIT | 318 |
| `tsql/SqlScriptDOM/` | [microsoft/SqlScriptDOM](https://github.com/microsoft/SqlScriptDOM), `Test/SqlDom/TestScripts/` | `3ea69b6` | MIT | 486 |
| `tsql/ola-hallengren/` | [olahallengren/sql-server-maintenance-solution](https://github.com/olahallengren/sql-server-maintenance-solution) | `2e384cf` | MIT | 5 |
| `tsql/first-responder-kit/` | [BrentOzarULTD/SQL-Server-First-Responder-Kit](https://github.com/BrentOzarULTD/SQL-Server-First-Responder-Kit) | `8405c6d` | MIT | 4 |
| `bigquery/bigquery-utils/` | [GoogleCloudPlatform/bigquery-utils](https://github.com/GoogleCloudPlatform/bigquery-utils) | `d5bde4f` | Apache-2.0 | 66 |
| `m/DataConnectors/` | [microsoft/DataConnectors](https://github.com/microsoft/DataConnectors) | `c7b9d81` | MIT | 272 |
| `mdx/sql-docs/` | [MicrosoftDocs/sql-docs](https://github.com/MicrosoftDocs/sql-docs), `docs/mdx/` | `ec5c180` | MIT (the docs' code samples, `LICENSE-CODE`) | 262 |
| `mdx/wide-world-importers/` | [microsoft/sql-server-samples](https://github.com/microsoft/sql-server-samples), the Wide World Importers multidimensional cube | `26dc125` | MIT | 1 |

## What was taken, and how

- **JSONTestSuite:** every parsing test. `y_` files must be accepted, `n_` files rejected, and `i_` files may go either way. They're copied byte for byte, since some test encodings.
- **SqlScriptDOM:** the test scripts for Microsoft's own T-SQL parser, without its error tests (`*ErrorTests.sql`, `*FailureTests.sql`, and `GetTokenTypesTests.sql`), which are deliberately invalid. Its baselines are left out too, since they're its own regenerated output.
- **Ola Hallengren and the First Responder Kit:** a few of the stored procedures, not the combined installers, which run to megabytes.
- **bigquery-utils:** its `.sql` files. Its `.sqlx` files are Dataform templates, not plain SQL.
- **DataConnectors:** every `.pq` file: connectors, which are section documents, and the test framework's queries.
- **MDX reference:** each fenced code block under an "Example" heading that looks like MDX, as a file of its own named after its page. The syntax blocks aren't real MDX, so they're left out.
- **Wide World Importers:** the MDX calculation script inside the cube's `.cube` file, with its `CALCULATE`, `CREATE MEMBER`, and `SCOPE` statements.
- **Text:** everything but JSON was converted to UTF-8 with LF line endings, as a pasted text box gives it to Fair Copy. One SqlScriptDOM script, `CreateExternalTableStatementTests160.sql`, was Windows-1252.

## Left out

- [antlr/grammars-v4](https://github.com/antlr/grammars-v4)'s T-SQL examples: no license file covers them.
- [Mondrian](https://github.com/pentaho/mondrian)'s MDX tests: it's under the Business Source License now.
- [GoogleSQL's compliance tests](https://github.com/google/zetasql): good BigQuery material, but the queries are mixed with expected results, and some GoogleSQL isn't BigQuery.
