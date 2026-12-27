// Rebuild photos.js from the current contents of assets/photos/.
const fs = require('node:fs');
const path = require('node:path');
const dir = path.join(__dirname, 'assets', 'photos');
const files = fs.readdirSync(dir, { withFileTypes: true })
  .filter(entry => entry.isFile() && /\.(jpe?g|png|webp)$/i.test(entry.name))
  .map(entry => 'assets/photos/' + entry.name)
  .sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));
const contents = '// Обновляется командой node update-photos.cjs. Можно редактировать вручную.\n' +
  'window.PHOTO_PATHS = ' + JSON.stringify(files, null, 2) + ';\n';
fs.writeFileSync(path.join(__dirname, 'photos.js'), contents, 'utf8');
console.log('Фотографий в списке: ' + files.length);
