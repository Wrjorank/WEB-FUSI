import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// To avoid executing p3r-build.js's top level code
const scriptPath = path.join(__dirname, 'pyton-ai/Persona-3-Reload-Fusion-Custom/tools/p3r-build.js');
const text = fs.readFileSync(scriptPath, 'utf8');

const match = text.match(/(const ARC_SHORT = [\s\S]*?\nfunction parse\s*\([\s\S]*?return db\n})/);
if (!match) {
    console.error("Could not find parse function in p3r-build.js");
    process.exit(1);
}

// Evaluate the extracted code to get the parse function
const parseSrc = match[1];
const parse = new Function(`
    ${parseSrc}
    return parse;
`)();

// Now parse the markdown file
const mdPath = path.join(__dirname, 'pyton-ai/Persona-3-Reload-Fusion-Custom/docs/p3r/combat.md');
const mdText = fs.readFileSync(mdPath, 'utf8');

const db = parse(mdText);

// Create directory if it doesn't exist
const outDir = path.join(__dirname, 'pyton-ai/data');
if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
}

// Write the parsed DB to JSON
fs.writeFileSync(path.join(outDir, 'combat_db.json'), JSON.stringify(db, null, 2));
console.log("Successfully exported combat_db.json");
