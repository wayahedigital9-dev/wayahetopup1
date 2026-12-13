const dns = require('dns');
const dnsPromises = dns.promises;

// Override
const _originalLookup = dns.lookup;
let callCount = 0;
dns.lookup = function(hostname, options, callback) {
    callCount++;
    console.log(`[DNS.lookup call #${callCount}] hostname: ${hostname}, options:`, options);
    if (typeof options === 'function') { callback = options; options = {}; }
    options.family = 4;
    return _originalLookup.call(dns, hostname, options, callback);
};

const axios = require('axios');

async function test() {
    console.log('Test dengan override:');
    try {
        const res = await axios.get('https://api.telegram.org/bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe', { timeout: 10000 });
        console.log('Success:', res.data.result.first_name, 'lookup calls:', callCount);
    } catch (e) {
        console.error('Error:', e.message.substring(0, 100), 'lookup calls:', callCount);
    }
}

test();
