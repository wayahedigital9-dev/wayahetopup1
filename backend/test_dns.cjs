const dns = require('dns');
const dnsPromises = dns.promises;

async function test() {
    try {
        const addresses = await dnsPromises.lookup('api.telegram.org', { all: true });
        console.log('DNS resolution for api.telegram.org:');
        addresses.forEach(addr => {
            console.log(`  ${addr.family === 4 ? 'IPv4' : 'IPv6'}: ${addr.address}`);
        });
    } catch (e) {
        console.error('DNS error:', e.message);
    }
}

test();
