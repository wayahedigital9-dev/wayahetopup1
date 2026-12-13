const dns = require('dns');
const dnsPromises = dns.promises;
const tls = require('tls');
const https = require('https');
const axios = require('axios');

// Custom DNS resolver yang hanya return IPv4
async function resolveIPv4(hostname) {
    const addresses = await dnsPromises.lookup(hostname, { family: 4 });
    return addresses.address;
}

// Custom Agent yang pakai IPv4 only
class IPv4Agent {
    constructor(options) {
        this.options = options;
    }
    
    createConnection(options, callback) {
        // Resolve hostname ke IPv4
        resolveIPv4(options.host).then(ipv4Address => {
            const socket = tls.connect({
                host: ipv4Address,
                port: options.port,
                servername: options.host,
                rejectUnauthorized: options.rejectUnauthorized !== false,
                timeout: options.timeout || 15000
            }, callback);
            
            socket.on('error', (e) => {
                console.error('Socket error:', e.message);
            });
        });
        
        return null; // Dummy return
    }
}

async function test() {
    console.log('Test dengan custom IPv4 agent:');
    try {
        const agent = new IPv4Agent({});
        const res = await axios.get('https://api.telegram.org/bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe', {
            timeout: 15000,
            httpsAgent: agent
        });
        console.log('Success:', res.data.result.first_name);
    } catch (e) {
        console.error('Error:', e.message.substring(0, 100));
    }
}

test();
