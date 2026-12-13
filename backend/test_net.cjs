const dns = require('dns');
const dnsPromises = dns.promises;
const net = require('net');
const tls = require('tls');

async function test() {
    // Resolve DNS
    const addresses = await dnsPromises.lookup('api.telegram.org', { all: true });
    const ipv4Address = addresses.find(a => a.family === 4).address;
    console.log('IPv4 address:', ipv4Address);
    
    // Create TCP connection to IPv4 only
    const socket = net.createConnection({
        host: ipv4Address,
        port: 443
    }, () => {
        console.log('TCP connected');
    });
    
    socket.on('error', (e) => {
        console.error('TCP error:', e.message);
        socket.destroy();
    });
    
    // Upgrade to TLS
    const tlsSocket = new tls.TLSSocket(socket, {
        servername: 'api.telegram.org',
        rejectUnauthorized: true
    });
    
    tlsSocket.on('secureConnect', () => {
        console.log('TLS connected');
        
        // Send HTTP request
        tlsSocket.write('GET /bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe HTTP/1.1\r\n');
        tlsSocket.write('Host: api.telegram.org\r\n');
        tlsSocket.write('Connection: close\r\n');
        tlsSocket.write('\r\n');
    });
    
    let data = '';
    tlsSocket.on('data', chunk => {
        data += chunk.toString();
        if (data.includes('\r\n\r\n')) {
            const body = data.split('\r\n\r\n')[1];
            console.log('Response:', body.substring(0, 100));
            tlsSocket.destroy();
        }
    });
    
    tlsSocket.on('error', (e) => {
        console.error('TLS error:', e.message);
    });
    
    tlsSocket.setTimeout(10000, () => {
        console.error('Timeout!');
        tlsSocket.destroy();
    });
}

test();
