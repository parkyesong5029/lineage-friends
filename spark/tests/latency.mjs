import {createServer,connect} from 'node:net';
import {once} from 'node:events';

// Add transport latency in an isolated local database test. No message is
// parsed or logged. Both endpoints are fixed to IPv4 loopback.
export async function delayedDatabase(ms=225){
  const host='127.0.0.1',sockets=new Set(),timers=new Set();
  const server=createServer(a=>{
    const b=connect({host,port:19000});
    for(const [src,dest] of [[a,b],[b,a]]){
      src.setNoDelay(true);
      sockets.add(src);
      src.on('error',()=>src.destroy());
      src.on('close',()=>{sockets.delete(src);dest.destroy();});
      src.on('data',chunk=>{
        const timer=setTimeout(()=>{
          timers.delete(timer);
          if(!dest.destroyed)dest.write(chunk);
        },ms);
        timers.add(timer);
      });
    }
  });
  server.listen(0,host);
  await once(server,'listening');
  return {port:server.address().port,close(){
    for(const timer of timers)clearTimeout(timer);
    for(const socket of sockets)socket.destroy();
    server.close();
  }};
}
