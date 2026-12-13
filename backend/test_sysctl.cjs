const fs = require('fs');
const dns = require('dns');
const dnsPromises = dns.promises;

async function test() {
    try {
        const disableIpv6 = fs.readFileSync('/proc/sys/net/ipv6/conf/all/disable_ipv6', 'utf8').trim();
        console.log('disable_ipv6:', disableIpv6);
        
        const addresses = await dnsPromises.lookup('api.telegram.org', { all: true });
        console.log('DNS addresses:');
        addresses.forEach(a => console.log('  ' + a.family + ': ' + a.address));
    } catch (e) {
        console.error('Error:', e.message);
    }
}

test();
