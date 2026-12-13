const dns = require('dns');
const dnsPromises = dns.promises;

// Override DNS lookup
const _originalLookup = dns.lookup;
dns.lookup = function(hostname, options, callback) {
    if (typeof options === 'function') { callback = options; options = {}; }
    options.family = 4;
    console.log('[DNS.lookup] hostname:', hostname, 'family:', options.family);
    return _originalLookup.call(dns, hostname, options, callback);
};

const axios = require('axios');

async function test() {
    console.log('Test HTTP request:');
    try {
        const res = await axios.get('https://api.telegram.org/bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe', { timeout: 10000 });
        console.log('Success:', res.data.result.first_name);
    } catch (e) {
        console.error('Error:', e.message.substring(0, 100));
    }
}

test();
