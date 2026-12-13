// Test apakah dns.setDefaultResultOrder bekerja
const dns = require('dns');
dns.setDefaultResultOrder('ipv4first');

const dnsPromises = dns.promises;

async function test() {
    console.log('DNS lookup dengan ipv4first:');
    const addresses = await dnsPromises.lookup('api.telegram.org', { all: true });
    addresses.forEach(addr => {
        console.log('  ' + (addr.family === 4 ? 'IPv4' : 'IPv6') + ': ' + addr.address);
    });
    
    console.log('');
    console.log('HTTP request test dengan axios:');
    const axios = require('axios');
    try {
        const res = await axios.get('https://api.telegram.org/bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe', { timeout: 10000 });
        console.log('Success! Bot:', res.data.result.first_name);
    } catch (e) {
        console.error('Error:', e.message.substring(0, 100));
    }
}

test();
