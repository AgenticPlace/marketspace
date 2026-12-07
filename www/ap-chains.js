/* ap-chains.js: the chain connector of the marketspace site. One list of chains and one way to put a wallet on any
 * of them, for every page that asks "which chain?".
 *
 *   APChains.load()            -> Promise<{chains, source}>   every EVM chain; source is 'live' or 'built-in'
 *   APChains.ranked(query, n)  -> Promise<[chain]>            by market value of the chain's coin, then by name
 *   APChains.get(chainId)      -> Promise<chain | null>
 *   APChains.inft(chainId)     -> Promise<deployment | null>  the iNFT suite's addresses on that chain, if deployed
 *   APChains.connect(chainId, provider?) -> Promise<address>  connect, then switch the wallet (adding the chain if new)
 *
 * Sources, as on the ALLCHAIN board at agenticplace.pythai.net/allchain.html: the public registry at chainid.network
 * (read from the visitor's browser), ranked with the market-value snapshot in chains.json. If the registry cannot be
 * reached, the short built-in list in chains.json still works. No dependencies; nothing is sent anywhere else. */
(function (global) {
  'use strict';
  var me = document.currentScript, root = (me && me.getAttribute('data-root')) || '';
  var CFG = null, ALL = null;

  function json(url, ms) {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms || 12000);
    return fetch(url, { signal: c.signal }).then(function (r) { clearTimeout(t); if (!r.ok) throw new Error(url + ' answered ' + r.status); return r.json(); });
  }
  function usable(list) {
    return (list || []).filter(function (r) { return typeof r === 'string' && /^https:\/\//.test(r) && r.indexOf('${') < 0; });
  }
  function norm(c, cfg) {
    var m = cfg.marketcap[String(c.chainId)];
    return {
      chainId: c.chainId, name: c.name, shortName: c.shortName || '',
      nativeCurrency: c.nativeCurrency || { name: 'Ether', symbol: 'ETH', decimals: 18 },
      rpc: usable(c.rpc), explorers: (c.explorers || []).filter(function (e) { return e && e.url; }).map(function (e) { return e.url; }),
      testnet: !!c.testnet || /test|sepolia|devnet|holesky|amoy|fuji/i.test(c.name || ''),
      marketCap: m ? m.mcap : 0, inft: !!cfg.inft[String(c.chainId)]
    };
  }
  function config() { return CFG ? Promise.resolve(CFG) : json(root + 'chains.json').then(function (c) { CFG = c; return c; }); }
  function load() {
    if (ALL) return Promise.resolve(ALL);
    return config().then(function (cfg) {
      var builtin = cfg.builtin.map(function (c) { return norm(c, cfg); });
      return json(cfg.feed.chains, 15000).then(function (raw) {
        var seen = {}, chains = [];
        builtin.forEach(function (c) { seen[c.chainId] = c; });
        var gone = cfg.removed || {}, names = gone.names || [], syms = (gone.symbols || []).map(function (x) { return String(x).toUpperCase(); });
        raw.forEach(function (c) {
          var nm = String(c.name || '').toLowerCase(), sy = String((c.nativeCurrency || {}).symbol || '').toUpperCase();
          if (syms.indexOf(sy) >= 0 || names.some(function (x) { return nm.indexOf(x) >= 0; })) return; // chains.json "removed"
          var n = norm(c, cfg);
          if (seen[n.chainId]) { if (!n.rpc.length) n.rpc = seen[n.chainId].rpc; if (!n.explorers.length) n.explorers = seen[n.chainId].explorers; n.testnet = n.testnet || seen[n.chainId].testnet; delete seen[n.chainId]; }
          chains.push(n);
        });
        Object.keys(seen).forEach(function (k) { chains.push(seen[k]); });
        ALL = { chains: chains, source: 'live' }; return ALL;
      }).catch(function () { ALL = { chains: builtin, source: 'built-in' }; return ALL; });
    });
  }
  function order(a, b) {
    return (b.inft - a.inft) || (b.marketCap - a.marketCap) || a.name.localeCompare(b.name);
  }
  function ranked(query, limit) {
    return load().then(function (d) {
      var q = String(query || '').trim().toLowerCase();
      var out = d.chains.filter(function (c) {
        return !q || c.name.toLowerCase().indexOf(q) >= 0 || String(c.chainId) === q || c.shortName.toLowerCase() === q || c.nativeCurrency.symbol.toLowerCase() === q;
      }).sort(order);
      return limit ? out.slice(0, limit) : out;
    });
  }
  function get(chainId) {
    return load().then(function (d) { return d.chains.filter(function (c) { return c.chainId === Number(chainId); })[0] || null; });
  }
  function inft(chainId) { return config().then(function (cfg) { return cfg.inft[String(chainId)] || null; }); }
  function hex(n) { return '0x' + Number(n).toString(16); }

  function connect(chainId, provider) {
    var eth = provider || global.ethereum;
    if (!eth) return Promise.reject(new Error('No browser wallet found. Install one, then reload this page.'));
    var account;
    return eth.request({ method: 'eth_requestAccounts' }).then(function (a) {
      account = a[0];
      return eth.request({ method: 'eth_chainId' });
    }).then(function (now) {
      if (parseInt(now, 16) === Number(chainId)) return;
      return eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex(chainId) }] }).catch(function (e) {
        if (!e || (e.code !== 4902 && !/unrecognized|not been added|unknown chain/i.test(e.message || ''))) throw e;
        return get(chainId).then(function (c) {
          if (!c || !c.rpc.length) throw new Error('No public RPC address is known for chain ' + chainId + ', so the wallet cannot add it.');
          var p = { chainId: hex(chainId), chainName: c.name, nativeCurrency: c.nativeCurrency, rpcUrls: c.rpc.slice(0, 3) };
          if (c.explorers.length) p.blockExplorerUrls = c.explorers.slice(0, 2);
          return eth.request({ method: 'wallet_addEthereumChain', params: [p] });
        });
      });
    }).then(function () { return eth.request({ method: 'eth_chainId' }); }).then(function (now) {
      if (parseInt(now, 16) !== Number(chainId)) throw new Error('The wallet stayed on another chain.');
      return account;
    });
  }

  global.APChains = { load: load, ranked: ranked, get: get, inft: inft, connect: connect, config: config };
})(window);
