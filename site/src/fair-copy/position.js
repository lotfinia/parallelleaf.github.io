// Positions in a text, as Fair Copy reports them: 1-based lines and columns, with columns counted in UTF-16 code
// units, as a textarea's selection counts them. Line breaks are \n: textareas turn \r\n into \n.

/**
 * The line and column of an offset.
 * @param {string} text
 * @param {number} offset
 * @returns {{ line: number, column: number, offset: number }}
 */
export function at(text, offset) {
  const clamped = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  let start = 0;
  for (let i = text.indexOf('\n'); i !== -1 && i < clamped; i = text.indexOf('\n', i + 1)) {
    line++;
    start = i + 1;
  }
  return { line, column: clamped - start + 1, offset: clamped };
}

/**
 * The offset of a line and column, clamped to the text.
 * @param {string} text
 * @param {number} line
 * @param {number} column
 */
export function offsetOf(text, line, column) {
  let start = 0;
  for (let n = 1; n < line; n++) {
    const next = text.indexOf('\n', start);
    if (next === -1) return text.length;
    start = next + 1;
  }
  const end = text.indexOf('\n', start);
  const lineEnd = end === -1 ? text.length : end;
  return Math.min(start + Math.max(0, column - 1), lineEnd);
}

/**
 * A problem at a line and column.
 * @typedef {{ line: number, column: number, offset: number, message: string }} Problem
 */

/**
 * @param {string} text
 * @param {number} offset
 * @param {string} message
 * @returns {Problem}
 */
export const problemAt = (text, offset, message) => ({ ...at(text, offset), message });

/**
 * @param {string} text
 * @param {number} line
 * @param {number} column
 * @param {string} message
 * @returns {Problem}
 */
export const problemAtLine = (text, line, column, message) => ({ ...at(text, offsetOf(text, line, column)), message });
