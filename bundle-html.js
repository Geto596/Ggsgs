import fs from 'fs';
import path from 'path';

const distDir = path.resolve('dist');
const htmlPath = path.join(distDir, 'index.html');
if (fs.existsSync(htmlPath)) {
  let html = fs.readFileSync(htmlPath, 'utf8');
  
  const cssMatch = html.match(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/);
  if (cssMatch) {
    const cssFile = path.join(distDir, cssMatch[1]);
    if (fs.existsSync(cssFile)) {
      const cssContent = fs.readFileSync(cssFile, 'utf8');
      html = html.replace(cssMatch[0], `<style>\n${cssContent}\n</style>`);
    }
  }

  const jsMatch = html.match(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/);
  if (jsMatch) {
    const jsFile = path.join(distDir, jsMatch[1]);
    if (fs.existsSync(jsFile)) {
      const jsContent = fs.readFileSync(jsFile, 'utf8');
      html = html.replace(jsMatch[0], `<script type="module">\n${jsContent}\n</script>`);
    }
  }

  fs.writeFileSync(path.join(distDir, 'game.html'), html, 'utf8');
  if (!fs.existsSync(path.resolve('public'))) {
    fs.mkdirSync(path.resolve('public'));
  }
  fs.writeFileSync(path.resolve('public', 'game.html'), html, 'utf8');
  console.log('Successfully generated single-file game.html!');
}
