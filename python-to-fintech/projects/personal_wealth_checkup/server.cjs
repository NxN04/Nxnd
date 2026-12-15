const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const file = path.join(__dirname, 'index.html');
const server = http.createServer((req, res) => {
  if (req.url !== '/' && req.url !== '/index.html') {
    res.writeHead(404, {'Content-Type':'text/plain; charset=utf-8'});
    return res.end('Not found');
  }
  fs.createReadStream(file).pipe(res);
});
server.listen(8765, '127.0.0.1', () => console.log('Wealth Checkup running at http://127.0.0.1:8765/'));

