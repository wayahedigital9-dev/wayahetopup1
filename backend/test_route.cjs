const dns = require('dns');
const dnsPromises = dns.promises;
const https = require('https');

async function test() {
    console.log('DNS lookup:');
    const addresses = await dnsPromises.lookup('api.telegram.org', { all: true });
    addresses.forEach(a => console.log('  ' + a.family + ': ' + a.address));
    
    console.log('');
    console.log('Test connection to each address:');
    
    for (const addr of addresses) {
        const family = addr.family === 4 ? 'IPv4' : 'IPv6';
        console.log(family + ' (' + addr.address + '):');
        
        const options = {
            hostname: 'api.telegram.org',
            port: 443,
            path: '/bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe',
            method: 'GET',
            timeout: 5000,
            // Bind to specific address family
            localAddress: addr.address.includes(':') ? addr.address : null
        };
        
        // For IPv6, we need to set the family
        if (addr.family === 6) {
            options.localAddress = addr.address;
        }
        
        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                console.log('  Response OK:', JSON.parse(data).ok);
            });
        });
        req.on('error', (e) => {
            console.log('  Error:', e.message.substring(0, 50));
        });
        req.on('timeout', () => {
            console.log('  Timeout!');
            req.destroy();
        });
        req.end();
        
        // Wait before next test
        await new Promise(resolve => setTimeout(resolve, 2000));
    }
}

test();
