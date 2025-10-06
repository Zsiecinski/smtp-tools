/**
 * Parse key=value pairs from text, supporting quoted values
 * @param {string} text - Input text to parse
 * @returns {Object} Parsed key-value pairs
 */
export function parseArgs(text) {
  if (!text || typeof text !== 'string') {
    return {};
  }

  const result = {};
  const regex = /(\w+)=(?:"([^"]*)"|([^\s]+))/g;
  let match;

  while ((match = regex.exec(text)) !== null) {
    const key = match[1].toLowerCase();
    const value = match[2] !== undefined ? match[2] : match[3];
    result[key] = value;
  }

  return result;
}
