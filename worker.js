// Cloudflare Worker: proxy CORS personale per "Cielo sopra casa"
// Nell'app (⚙️ Proxy CORS personale) metti: https://<nome>.<account>.workers.dev/?url=
const ALLOWED=['api.adsb.lol','api.airplanes.live','opendata.adsb.fi','opensky-network.org','api.adsbdb.com'];
export default {
  async fetch(req){
    const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,OPTIONS','Access-Control-Allow-Headers':'*'};
    if(req.method==='OPTIONS') return new Response(null,{headers:cors});
    const target=new URL(req.url).searchParams.get('url');
    if(!target) return new Response('manca ?url=',{status:400,headers:cors});
    let t; try{t=new URL(target);}catch{return new Response('url non valido',{status:400,headers:cors});}
    if(!ALLOWED.includes(t.hostname)) return new Response('host non consentito',{status:403,headers:cors});
    const r=await fetch(t.toString(),{headers:{'User-Agent':'cielo-sopra-casa','Accept':'application/json'}});
    const h=new Headers(r.headers); for(const[k,v] of Object.entries(cors)) h.set(k,v); h.set('Cache-Control','no-store');
    return new Response(r.body,{status:r.status,headers:h});
  }
};
