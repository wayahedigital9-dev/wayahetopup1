const dns = require('dns');
const dnsPromises = dns.promises;

async function test() {
    console.log('Default result order:', dns.getDefaultResultOrder());
    
    dns.setDefaultResultOrder('ipv4first');
    console.log('After set ipv4first:', dns.getDefaultResultOrder());
    
    const addresses = await dnsPromises.lookup('api.telegram.org', { all: true });
    console.log('DNS addresses (ipv4first):');
    addresses.forEach(a => console.log('  ' + a.family + ': ' + a.address));
    
    console.log('');
    console.log('Test HTTP request:');
    const https = require('https');
    
    const req = https.get('https://api.telegram.org/bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe', (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
            console.log('Response OK:', JSON.parse(data).ok);
        });
    });
    req.on('error', (e) => {
        console.error('Error:', e.message, 'code:', e.code);
    });
    req.setTimeout(10000, () => {
        console.error('Timeout!');
        req.destroy();
    });
}

test();
