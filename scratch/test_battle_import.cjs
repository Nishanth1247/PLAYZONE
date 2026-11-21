// Prototype test for battle import parser
function parseCSVLine(line) {
  const values = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"' || char === "'") {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      values.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  values.push(current.trim());
  return values.map(v => v.replace(/^["']|["']$/g, '').trim());
}

console.log("CSV line parser test:", parseCSVLine('Thalapathy Vijay, 95, 2.0, "Tamil Cinema, Action"'));
