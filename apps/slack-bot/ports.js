import { createConnection } from 'node:net';

/**
 * Probe host ports for reachability
 * @param {string} host - Host to probe
 * @param {Array<number>} ports - Ports to check (default: [25, 465, 587])
 * @param {number} timeoutMs - Timeout in milliseconds (default: 3000)
 * @returns {Promise<Array>} Array of port probe results
 */
export async function probeHostPorts(host, ports = [25, 465, 587], timeoutMs = 3000) {
  const results = [];
  
  for (const port of ports) {
    try {
      const result = await probePort(host, port, timeoutMs);
      results.push(result);
    } catch (error) {
      results.push({
        port,
        ok: false,
        error: error.message
      });
    }
  }
  
  return results;
}

/**
 * Probe a single port
 * @param {string} host - Host to probe
 * @param {number} port - Port to check
 * @param {number} timeoutMs - Timeout in milliseconds
 * @returns {Promise<Object>} Port probe result
 */
function probePort(host, port, timeoutMs) {
  return new Promise((resolve) => {
    const socket = createConnection(port, host);
    const timeout = setTimeout(() => {
      socket.destroy();
      resolve({
        port,
        ok: false,
        error: 'Connection timeout'
      });
    }, timeoutMs);
    
    socket.on('connect', () => {
      clearTimeout(timeout);
      socket.destroy();
      resolve({
        port,
        ok: true
      });
    });
    
    socket.on('error', (error) => {
      clearTimeout(timeout);
      socket.destroy();
      resolve({
        port,
        ok: false,
        error: error.message
      });
    });
  });
}
