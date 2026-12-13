const dns = require('dns');
const dnsPromises = dns.promises;
const https = require('https');

async function test() {
    console.log('DNS resolve4:');
    try {
        const addresses = await dnsPromises.resolve4('api.telegram.org');
        console.log('IPv4 addresses:', addresses);
        
        const ip = addresses[0];
        console.log('Using IP:', ip);
        
        const options = {
            hostname: 'api.telegram.org',
            port: 443,
            path: '/bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe',
            method: 'GET',
            timeout: 10000
        };
        
        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                console.log('Response OK:', JSON.parse(data).ok);
            });
        });
        req.on('error', (e) => {
            console.error('Error:', e.message, 'code:', e.code);
        });
        req.on('timeout', () => {
            console.error('Timeout!');
            req.destroy();
        });
        req.end();
    } catch (e) {
        console.error('DNS error:', e.message);
    }
}

test();
