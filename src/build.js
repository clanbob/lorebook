// Puts the parts together into the one file people open. Usage: node build.js <output.html>
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = __dirname, read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const js = ['1-core.js', '2-ui.js', '3-merge.js', '4-graph.js', '5-map.js', '6-time.js', '7-desktop.js', '8-lock.js', '9-ai.js', '10-ai-tools.js', '11-main.js'].map(read).join('\n');
new vm.Script(js, { filename: 'lorebook.js' });   // throws on a syntax error
if (/<\/script/i.test(js)) throw new Error('script text would close its own tag');
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<!-- Blocks every network request: this page cannot send or load anything. Pictures come only from this page itself (data:) or from what is kept in this browser (blob:). -->
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="dark">
<title>Lorebook</title>
<style>
${read('style.css')}</style>
</head>
<body>

${read('body.html')}
<script>
${js}</script>
</body>
</html>
`;
fs.writeFileSync(process.argv[2], html);
console.log('built', process.argv[2], (html.length / 1024).toFixed(1) + ' KB');
