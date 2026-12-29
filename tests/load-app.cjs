const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Match the browser's deferred script order and keep real file names in stack traces.
module.exports = function loadApp(entry = path.join(__dirname, '..', 'index.html')) {
  const html = fs.readFileSync(entry, 'utf8');
  const scripts = Array.from(html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g), ([, src]) => {
    const filename = path.resolve(path.dirname(entry), src);
    return new vm.Script(fs.readFileSync(filename, 'utf8'), { filename });
  });
  if (!scripts.length) throw new Error('No application scripts found in ' + entry);
  return {
    html,
    run(context) {
      for (const script of scripts) script.runInContext(context);
    },
  };
};
