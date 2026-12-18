# x402 infrastructure on 0G Aristotle and Injective

Prepared 2026-12-14. Not deployed. Signed by **mindx.eth** (`0x92d7795EF1e654543b15a3945ABe9a6B620b4871`), the
estate's admin address, never by bankon.eth: this is plumbing, and bankon.eth stays the OVERLORD for tokens.

| Chain | Step | Address | Gas (copy) |
|---|---|---|---|
| 0G Aristotle | DelegationManager, owner mindx.eth | `0xFE379DBD5C406bF694Bb8C2a5adb9C6819412Adb` | 2,597,734 |
| 0G Aristotle | EIP7702StatelessDeleGator on it (bankon.eth's account code on 0G) | `0x0886C312829497f362272aB9d63cE7Fc9849B7Dc` | 2,489,521 |
| Injective | x402ExactPermit2Proxy, no owner, its usual address | `0x402085c248EeA27D92E8b30b2C58ed07f9E20001` | 709,183 |
| Injective | DelegationManager, owner mindx.eth | `0xFE379DBD5C406bF694Bb8C2a5adb9C6819412Adb` | 2,597,734 |

Cost at 2026-12-14 prices: about **0.021 0G** and **0.0005 INJ**. mindx.eth holds neither yet: fund it first.

- **Upstream bytes, one argument changed.** `calls/` holds MetaMask's own Ethereum creation input and coinbase/x402's
  published init code. `script/build.py` checks those still give upstream's addresses, then swaps only the
  constructor arguments: owner → mindx.eth, and the DeleGator's DelegationManager → ours. Same audited code, our owner.
- **Why not MetaMask's usual address:** that copy's owner, who can pause it, is MetaMask's deployer. Operator decision
  2026-12-14: mindx.eth is admin. MetaMask's apps expect their own addresses, so these are used through our pages.
- **bankon.eth on 0G** would point its 7702 delegation at `0x0886…B7Dc` there (on Ethereum and Polygon it uses
  MetaMask's `0x63c0…b32b`). Injective ignored 7702 in a test, so there the DelegationManager serves smart accounts only.
- **Rehearsed:** `script/rehearse.sh`, 16/16 on copies of both networks: every address empty on the live network,
  code lands, owner is mindx.eth, a stranger cannot pause, mindx.eth can, the DeleGator answers to our manager, the
  proxy uses Permit2. Uses chain RPCs only, no Blockscout credits.
- **Send:** each step is `to` = the CREATE2 proxy, `data` from `calls/calls.json`, from mindx.eth, any order per chain
  except the DeleGator after its DelegationManager. Verify sources the same day (MetaMask's and x402's published
  sources, the constructor arguments above).
