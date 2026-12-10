/* bankon-core.js: what the owner's mint page (bankon.html) reads from Ethereum and the transactions it prepares.
 * No DOM and no wallet in here, so the same code runs in the page and in the fork test
 * (ens/test/bankon-page-core.mjs). make(viem, pub, cfg) takes the viem module, a public client and the addresses.
 *
 * Two ways a name under the parent is minted, chosen by what the chain says about the parent:
 *   ENSv1 (the parent is still in the Name Wrapper): setSubnodeRecord on the Name Wrapper, setAddr on its resolver.
 *   ENSv2 (the parent is REGISTERED in the .eth registry and has its own registry): a PermissionedResolver for the
 *     name from the VerifiableFactory, then register() on the parent's registry. Same calls AgentNames makes.
 * And the move from one to the other: the four transactions `ens/scripts/agentens.sh parent` prints, rehearsed on a
 * mainnet fork by ens/test/rehearse-bankon-names-mainnet.sh. Salts and encodings are the tool's, so the addresses match. */

export const DEFAULTS = {
  parent: 'bankon.eth', chainId: 1, rpc: 'https://ethereum-rpc.publicnode.com', explorer: 'https://etherscan.io', ensApp: 'https://app.ens.domains/',
  // ENSv2, from docs.ens.domains/learn/deployments (ens/config/mainnet.json); the .eth registry is discovered on chain
  universalResolver: '0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe',
  verifiableFactory: '0x77510ba162dfea3d8989e3f0928a691b345730d2', permissionedResolverImpl: '0x565b0f456a04ac9b48758190e90030623cff57c5',
  userRegistryFactory: '0x6b9bcaad92b05ed24d3e01950048b73e8633053f', userRegistryImpl: '0x3269b830b61b3186dc6d2f57cab118e2fbc3e2df',
  unlockedMigrationController: '0xab821ca676cf2e0790fa273526a165cfa86aeb64',
  // ENSv1
  nameWrapper: '0xD4416b13d2b3a9aBae7AcD5D6C2BbDBE25686401', registryV1: '0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e',
  // text records looked for on the parent before it moves, so they can be written again on its new resolver
  textKeys: ['avatar', 'url', 'description', 'com.twitter', 'com.github', 'org.telegram', 'com.discord', 'header', 'name', 'notice', 'keywords', 'location', 'email'],
};
export const TERMS = [['1 year', 31536000], ['10 years', 315360000], ['100 years', 3153600000]];

const ZERO = '0x0000000000000000000000000000000000000000';
const ALL_ROLES = 0x1111111111111111111111111111111111111111111111111111111111111111n;
// what a name's owner may do with its token: set a registry for names under it, set its resolver, hand those on, transfer
const TOKEN_ROLES = (1n << 20n) | ((1n << 20n) << 128n) | (1n << 24n) | ((1n << 24n) << 128n) | ((1n << 28n) << 128n);
const ROLE_REGISTRAR = 1n;

const fn = (name, inputs, outputs, mut) => ({ type: 'function', name, stateMutability: mut || (outputs ? 'view' : 'nonpayable'), inputs: inputs.map((t) => typeof t === 'string' ? { type: t } : t), outputs: (outputs || []).map((t) => typeof t === 'string' ? { type: t } : t) });
const GRANTS = { type: 'tuple[]', components: [{ type: 'address', name: 'account' }, { type: 'uint256', name: 'roleBitmap' }] };
const ABI = {
  ur: [fn('implementation', [], ['address']), fn('resolve', ['bytes', 'bytes'], ['bytes', 'address']), fn('reverse', ['bytes', 'uint256'], ['string', 'address', 'address'])],
  urImpl: [fn('ROOT_REGISTRY', [], ['address'])],
  registry: [
    fn('getSubregistry', ['string'], ['address']), fn('getResolver', ['string'], ['address']), fn('findOwner', ['string'], ['address']), fn('findExpiry', ['string'], ['uint64']),
    fn('getStatus', ['uint256'], ['uint8']), fn('getExpiry', ['uint256'], ['uint64']), fn('getParent', [], ['address', 'string']), fn('isEmancipated', [], ['bool']),
    fn('hasRootRoles', ['uint256', 'address'], ['bool']),
    fn('register', ['string', 'address', 'address', 'address', 'uint256', 'uint64'], ['uint256'], 'nonpayable'),
    fn('setSubregistry', ['uint256', 'address']), fn('setParent', ['address', 'string']),
  ],
  factory: [fn('proxyLogic', [], ['address']), fn('deployProxy', ['address', 'uint256', 'bytes'], ['address'], 'nonpayable'), fn('verifyContract', ['address'], ['address'])],
  resolverInit: [fn('initialize', [GRANTS, 'bytes[]'])],
  registryInit: [fn('initialize', [GRANTS])],
  resolverV2: [fn('setAddress', ['bytes', 'uint256', 'bytes']), fn('setText', ['bytes', 'string', 'string'])],
  profile: [fn('addr', ['bytes32'], ['address']), fn('text', ['bytes32', 'string'], ['string'])],
  controller: [fn('ETH_REGISTRY', [], ['address']), fn('NAME_WRAPPER', [], ['address'])],
  wrapper: [
    fn('getData', ['uint256'], ['address', 'uint32', 'uint64']), fn('ownerOf', ['uint256'], ['address']), fn('isApprovedForAll', ['address', 'address'], ['bool']), fn('setApprovalForAll', ['address', 'bool']), fn('canModifyName', ['bytes32', 'address'], ['bool']),
    fn('safeTransferFrom', ['address', 'address', 'uint256', 'uint256', 'bytes']),
    fn('setSubnodeRecord', ['bytes32', 'string', 'address', 'address', 'uint64', 'uint32', 'uint64'], ['bytes32'], 'nonpayable'),
  ],
  registryV1: [fn('owner', ['bytes32'], ['address']), fn('resolver', ['bytes32'], ['address'])],
  resolverV1: [fn('setAddr', ['bytes32', 'address'])],
};

export function validLabel(l) { return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(l); }

export function make(V, pub, config) {
  const C = Object.assign({}, DEFAULTS, config || {});
  const { encodeFunctionData, decodeFunctionResult, encodeAbiParameters, keccak256, namehash, labelhash, stringToHex, toHex, concat, getAddress, getContractAddress } = V;
  const P = namehash(C.parent), PLABEL = C.parent.replace(/\.eth$/, ''), PID = BigInt(labelhash(PLABEL));
  if (PLABEL.includes('.') || !C.parent.endsWith('.eth')) throw new Error('the parent must be a second-level .eth name');
  const read = (address, abi, functionName, args) => pub.readContract({ address, abi, functionName, args: args || [] });
  const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
  const hasCode = async (a) => { const c = await pub.getCode({ address: a }); return !!c && c !== '0x'; };
  const dns = (name) => concat(name.split('.').map((l) => { const b = stringToHex(l); return concat([toHex((b.length - 2) / 2, { size: 1 }), b]); }).concat(['0x00']));
  const call = (abi, functionName, args) => encodeFunctionData({ abi, functionName, args });
  const b32 = (s) => keccak256(stringToHex(s));
  const enc = (types, values) => encodeAbiParameters(types.map((type) => ({ type })), values);

  // CREATE2 address of a factory proxy (docs.ens.domains/ensv2/verifiable-factory, "Computing Addresses Off-chain")
  function predict(factory, logic, deployer, salt) {
    const outer = keccak256(enc(['address', 'uint256'], [deployer, BigInt(salt)]));
    const init = concat(['0x3d604d80600a3d3981f3363d3d373d3d3d363d73', logic, '0x5af43d82803e903d91602b57fd5bf3', outer]);
    return getContractAddress({ opcode: 'CREATE2', from: factory, salt: outer, bytecodeHash: keccak256(init) });
  }
  const saltOwnedResolver = (owner) => keccak256(enc(['bytes32', 'address', 'uint256'], [b32('OwnedResolver'), owner, 0n]));
  const saltRegistry = () => keccak256(enc(['bytes32', 'bytes32', 'uint256'], [b32('UserRegistry'), P, 0n]));
  const saltNameResolver = (owner, node) => keccak256(enc(['bytes32', 'address', 'uint256', 'bytes32'], [b32('AgentResolver'), owner, 0n, node]));

  let D = null; // discovered once: the .eth registry and the two factories' proxy logic
  async function discover() {
    if (D) return D;
    const impl = await read(C.universalResolver, ABI.ur, 'implementation');
    const root = await read(impl, ABI.urImpl, 'ROOT_REGISTRY');
    const [ethRegistry, resLogic, regLogic] = await Promise.all([
      read(root, ABI.registry, 'getSubregistry', ['eth']), read(C.verifiableFactory, ABI.factory, 'proxyLogic'), read(C.userRegistryFactory, ABI.factory, 'proxyLogic')]);
    if (same(ethRegistry, ZERO)) throw new Error('the .eth registry was not found from the Universal Resolver');
    return (D = { ethRegistry, resLogic, regLogic });
  }

  // Through the Universal Resolver, so it answers the same before and after the parent moves to ENSv2.
  async function resolve(name, functionName, args) {
    try {
      const [out] = await read(C.universalResolver, ABI.ur, 'resolve', [dns(name), call(ABI.profile, functionName, [namehash(name)].concat(args || []))]);
      return out && out !== '0x' ? decodeFunctionResult({ abi: ABI.profile, functionName, data: out }) : null;
    } catch (e) { return null; }
  }
  async function addressOf(name) { const a = await resolve(name, 'addr'); return a && !same(a, ZERO) ? getAddress(a) : null; }

  /** Everything the page shows about the parent, and what `account` may do. */
  async function state(account) {
    const d = await discover();
    const [status, v2owner, v2expiry, registry, wrapped, self] = await Promise.all([
      read(d.ethRegistry, ABI.registry, 'getStatus', [PID]), read(d.ethRegistry, ABI.registry, 'findOwner', [PLABEL]), read(d.ethRegistry, ABI.registry, 'getExpiry', [PID]),
      read(d.ethRegistry, ABI.registry, 'getSubregistry', [PLABEL]), read(C.nameWrapper, ABI.wrapper, 'getData', [BigInt(P)]), addressOf(C.parent)]);
    const s = { parent: C.parent, self, ethRegistry: d.ethRegistry, status: Number(status), expiry: Number(v2expiry), account: account || null,
      migrated: Number(status) === 2, owner: same(v2owner, ZERO) ? null : v2owner, registry: same(registry, ZERO) ? null : registry,
      holder: same(wrapped[0], ZERO) ? null : wrapped[0], fuses: Number(wrapped[1]), locked: (Number(wrapped[1]) & 1) === 1, wrapperExpiry: Number(wrapped[2]) };
    // ENSv2 mints through the parent's registry; ENSv1 through the Name Wrapper. v2 wins as soon as the parent is REGISTERED.
    s.mode = s.migrated ? 'v2' : s.holder ? 'v1' : 'none';
    s.emancipated = s.registry ? await read(s.registry, ABI.registry, 'isEmancipated').catch(() => null) : null;
    // On ENSv1 the parent's own address mints only once the wallet holding the token has approved it on the Name Wrapper.
    s.selfApproved = s.mode === 'v1' && s.self && !same(s.self, s.holder) ? await read(C.nameWrapper, ABI.wrapper, 'isApprovedForAll', [s.holder, s.self]) : false;
    s.can = { mint: false, migrate: false, finish: false };
    if (account) {
      if (s.mode === 'v2' && s.registry) s.can.mint = await read(s.registry, ABI.registry, 'hasRootRoles', [ROLE_REGISTRAR, account]).catch(() => false);
      if (s.mode === 'v1') { s.can.mint = await read(C.nameWrapper, ABI.wrapper, 'canModifyName', [P, account]); s.can.migrate = same(account, s.holder) && !s.locked; }
      if (s.mode === 'v2' && same(account, s.owner)) s.can.finish = (await migratePlan(account, s)).steps.length > 0;
    }
    return s;
  }

  /** Is label.parent free, and if not, who has it. */
  async function lookup(label, s) {
    const name = label + '.' + C.parent;
    if (!validLabel(label)) return { name, valid: false };
    let owner = null, expiry = 0;
    if (s.mode === 'v2') {
      if (!s.registry) return { name, valid: true, free: false, noRegistry: true };
      const [st, o, e] = await Promise.all([read(s.registry, ABI.registry, 'getStatus', [BigInt(labelhash(label))]), read(s.registry, ABI.registry, 'findOwner', [label]), read(s.registry, ABI.registry, 'findExpiry', [label])]);
      if (Number(st) === 0) return { name, valid: true, free: true };
      owner = same(o, ZERO) ? null : o; expiry = Number(e);
    } else {
      const o = await read(C.registryV1, ABI.registryV1, 'owner', [namehash(name)]);
      if (same(o, ZERO)) return { name, valid: true, free: true };
      owner = same(o, C.nameWrapper) ? await read(C.nameWrapper, ABI.wrapper, 'ownerOf', [BigInt(namehash(name))]) : o; // a wrapped name: who holds its token
    }
    return { name, valid: true, free: false, owner, expiry, address: await addressOf(name) };
  }

  /** The transactions that mint label.parent to `owner`, signed by `account`. Steps already done on chain are left out. */
  async function mintPlan(account, label, owner, termSeconds, s) {
    const name = label + '.' + C.parent, node = namehash(name), steps = [];
    if (s.mode === 'v2') {
      const d = await discover(), salt = saltNameResolver(owner, node), resolver = predict(C.verifiableFactory, d.resLogic, account, salt);
      if (!(await hasCode(resolver))) steps.push({ say: 'Make the name its own resolver, with ' + owner + ' as its address and its only editor', to: C.verifiableFactory,
        data: call(ABI.factory, 'deployProxy', [C.permissionedResolverImpl, BigInt(salt), call(ABI.resolverInit, 'initialize', [[{ account: owner, roleBitmap: ALL_ROLES }], [call(ABI.resolverV2, 'setAddress', [dns(name), 60n, owner])]])]) });
      const block = await pub.getBlock(); const expiry = block.timestamp + BigInt(termSeconds);
      steps.push({ say: 'Register ' + name + ' to ' + owner + ' in ' + C.parent + "'s registry", to: s.registry,
        data: call(ABI.registry, 'register', [label, owner, ZERO, resolver, TOKEN_ROLES, expiry]) });
      return { name, steps, resolver, expiry: Number(expiry) };
    }
    // ENSv1: the wallet creates the name for itself, writes the address, then hands it over if it is for someone else
    const resolver = await read(C.registryV1, ABI.registryV1, 'resolver', [P]);
    const cur = await read(C.registryV1, ABI.registryV1, 'owner', [node]);
    const create = (to) => ({ to: C.nameWrapper, data: call(ABI.wrapper, 'setSubnodeRecord', [P, label, to, resolver, 0n, 0, 0n]) });
    if (same(cur, ZERO)) steps.push(Object.assign({ say: 'Create ' + name + ' in the Name Wrapper, held by your wallet' }, create(account)));
    if (!same(await addressOf(name), owner)) steps.push({ say: 'Set its address to ' + owner, to: resolver, data: call(ABI.resolverV1, 'setAddr', [node, owner]) });
    const held = same(cur, C.nameWrapper) ? await read(C.nameWrapper, ABI.wrapper, 'ownerOf', [BigInt(node)]) : cur;
    if (!same(owner, account) && !same(held, owner)) steps.push(Object.assign({ say: 'Hand the name to ' + owner }, create(owner)));
    return { name, steps, resolver };
  }

  /** The parent's own records as they resolve now, to be written again on its ENSv2 resolver. */
  async function parentRecords() {
    const texts = {};
    const vals = await Promise.all(C.textKeys.map((k) => resolve(C.parent, 'text', [k])));
    C.textKeys.forEach((k, i) => { if (vals[i]) texts[k] = vals[i]; });
    return { address: await addressOf(C.parent), texts };
  }

  /** The transactions that move the parent to ENSv2 and give it a registry, signed by the wallet holding the wrapped
   *  name. Steps already done are left out, so the page calls this again after each one. One-way. */
  async function migratePlan(account, s) {
    const d = await discover(), steps = [];
    const resolver = predict(C.verifiableFactory, d.resLogic, account, saltOwnedResolver(account));
    const registry = s.registry || predict(C.userRegistryFactory, d.regLogic, account, saltRegistry());
    const [resThere, regThere] = await Promise.all([hasCode(resolver), hasCode(registry)]);
    let records = null;
    if (!s.migrated) {
      if (!same(account, s.holder)) throw new Error('only the wallet where the wrapped name sits can move it');
      if (s.locked) throw new Error(C.parent + ' is Locked in the Name Wrapper: it moves through the LockedMigrationController, which this page does not do');
      const [er, nw] = await Promise.all([read(C.unlockedMigrationController, ABI.controller, 'ETH_REGISTRY'), read(C.unlockedMigrationController, ABI.controller, 'NAME_WRAPPER')]);
      if (!same(er, d.ethRegistry) || !same(nw, C.nameWrapper)) throw new Error('the migration controller does not serve this registry and Name Wrapper');
      if (!resThere) {
        records = await parentRecords();
        const calls = [];
        if (records.address) calls.push(call(ABI.resolverV2, 'setAddress', [dns(C.parent), 60n, records.address]));
        Object.keys(records.texts).forEach((k) => calls.push(call(ABI.resolverV2, 'setText', [dns(C.parent), k, records.texts[k]])));
        steps.push({ say: 'Make ' + C.parent + ' a new resolver holding its ' + calls.length + ' record' + (calls.length === 1 ? '' : 's'), to: C.verifiableFactory,
          data: call(ABI.factory, 'deployProxy', [C.permissionedResolverImpl, BigInt(saltOwnedResolver(account)), call(ABI.resolverInit, 'initialize', [[{ account, roleBitmap: ALL_ROLES }], calls])]) });
      }
    }
    if (!regThere) steps.push({ say: 'Make the registry that will hold the names under ' + C.parent, to: C.userRegistryFactory,
      data: call(ABI.factory, 'deployProxy', [C.userRegistryImpl, BigInt(saltRegistry()), call(ABI.registryInit, 'initialize', [[{ account, roleBitmap: ALL_ROLES }]])]) });
    if (!s.migrated) steps.push({ say: 'Move ' + C.parent + ' to ENSv2. This is the step that cannot be undone', oneWay: true, to: C.nameWrapper,
      data: call(ABI.wrapper, 'safeTransferFrom', [account, C.unlockedMigrationController, BigInt(P), 1n,
        encodeAbiParameters([{ type: 'tuple', components: [{ type: 'string' }, { type: 'address' }, { type: 'address' }, { type: 'address' }] }], [[PLABEL, account, registry, resolver]])]) });
    else if (!s.registry) steps.push({ say: 'Point ' + C.parent + ' at its registry', to: d.ethRegistry, data: call(ABI.registry, 'setSubregistry', [PID, registry]) });
    const parent = regThere ? (await read(registry, ABI.registry, 'getParent').catch(() => [ZERO]))[0] : ZERO;
    if (!same(parent, d.ethRegistry)) steps.push({ say: 'Tell the registry which name it belongs to', to: registry, data: call(ABI.registry, 'setParent', [d.ethRegistry, PLABEL]) });
    return { steps, resolver, registry, records };
  }

  /** One approval on the Name Wrapper, from the wallet holding the token: `who` may then mint under the parent (ENSv1 only). */
  const approveStep = (who, on) => ({ say: (on ? 'Let ' : 'Stop letting ') + who + ' mint names under ' + C.parent, to: C.nameWrapper, data: call(ABI.wrapper, 'setApprovalForAll', [who, on]) });

  return { C, approveStep, state, lookup, mintPlan, migratePlan, parentRecords, addressOf, resolve, predict, discover };
}
