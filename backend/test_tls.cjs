const dns = require('dns');
const dnsPromises = dns.promises;
const tls = require('tls');

async function test() {
    // Resolve DNS untuk IPv4 only
    const addresses = await dnsPromises.lookup('api.telegram.org', { family: 4 });
    console.log('IPv4 address:', addresses.address);
    
    // Connect TLS ke IPv4 address
    const socket = tls.connect({
        host: addresses.address,
        port: 443,
        servername: 'api.telegram.org',
        rejectUnauthorized: true,
        timeout: 10000
    }, () => {
        console.log('TLS connected');
        
        // Send HTTP request
        socket.write('GET /bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe HTTP/1.1\r\n');
        socket.write('Host: api.telegram.org\r\n');
        socket.write('Connection: close\r\n');
        socket.write('\r\n');
    });
    
    socket.on('data', chunk => {
        const text = chunk.toString();
        console.log('Received:', text.substring(0, 200));
        socket.destroy();
    });
    
    socket.on('error', (e) => {
        console.error('Error:', e.message);
    });
    
    socket.on('timeout', () => {
        console.error('Timeout!');
        socket.destroy();
    });
}

test();
