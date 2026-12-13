const dns = require('dns');
const dnsPromises = dns.promises;
const axios = require('axios');

// Override DNS lookup untuk IPv4 only
const originalLookup = dns.lookup;
dns.lookup = function(hostname, options, callback) {
    if (typeof options === 'function') {
        callback = options;
        options = {};
    }
    // Force IPv4
    options.family = 4;
    return originalLookup.call(dns, hostname, options, callback);
};
dns.lookupAsync = async function(hostname, options) {
    if (typeof options === 'function') {
        throw new Error('Callback not supported');
    }
    options = options || {};
    options.family = 4;
    return await dnsPromises.lookup(hostname, options);
};

async function test() {
    console.log('Test dengan DNS override:');
    try {
        const res = await axios.get('https://api.telegram.org/bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe', { timeout: 10000 });
        console.log('Success:', res.data.result.first_name);
    } catch (e) {
        console.error('Error:', e.message.substring(0, 100));
    }
}

test();
