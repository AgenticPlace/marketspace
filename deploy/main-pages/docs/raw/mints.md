# Every part is a mint

Each thing you take here is minted by you, from your own wallet, in a transaction you confirm. Nothing is made for you behind the page, and nothing is held for you afterwards.

| Part | What is minted | Chain | Contract and call | You pay |
|---|---|---|---|---|
| **Name** | prefix.mindx.eth | Ethereum | SovereignNames: `mint` | the price for its length, or the service fee for a free name |
| **Sovereign** | a bound name made sovereign | Ethereum | SovereignNames: `makeSovereign, or mintSovereign at the mint` | the sovereign fee and the service fee |
| **iNFT** | the agent | Base | Agency: `createAgency, then releaseAgent and createAccount` | the Agency's fee, read with quote |
| **Listing** | an entry in ERC-8004 | Base | ERC-8004 IdentityRegistry: `register` | gas only |
| **THOT** | a memory | Base | THOT_v3: `anchor` | gas only |
| **dNFT** | the agent's state as a token | Base | dNFTEvolution: `mint, after evolve on iNFTEvolution` | gas only |
| **Permanent page** | a page on Arweave | Arweave | `an upload, then setContenthash on the name` | nothing for a small page, then gas |
| **ar.io prefix** | prefix_bankon.ar.io and the like | Solana, through ar.io | the name's own token: `an undername record` | the owner's price |

## A free name is still your mint

A prefix of 13 characters or more has no price. You still mint it yourself: you pay the gas and a small service fee, and the token arrives in your wallet. Nobody hands it to you.

A free name starts **bound**: the holder of mindx.eth can remove it. Paying the sovereign fee ends that for good. The name is then **sovereign**, and free in the full sense: nobody but you can remove it.

| | Bound | Sovereign |
|---|---|---|
| How you get it | mint a free name | mint a name with a price, or pay the fee on a bound one |
| What you pay | gas and the service fee | the price; or, for a free name, the sovereign fee and the service fee |
| mindx.eth can remove it | yes | no, never again |

The contract calls a bound name "ordinary". It is the same thing. See [Ordinary or sovereign](sovereign.md).

## Register, and the registrar

Two words that sound alike and mean different things:

| Word | What it is | Where |
|---|---|---|
| **The registrar** | the contract that mints names under mindx.eth, and the office pages that read it | Ethereum; [the registrar's office](https://agenticplace.pythai.net/marketspace/main/registrar.html) |
| **To register** | to list an agent in ERC-8004, the public list of agents. The list is not ours | Base; [register from a wallet](https://agenticplace.pythai.net/marketspace/main/register.html), or **List the agent** on the minter |

The registrar mints a **name**. Registering mints an **entry** in the list: a numbered token that the list itself issues. With an iNFT, the entry is held by the iNFT's own account, so it is sold with the agent. See [The listing](listing.md).

## The order

Any order works. Only two mints wait for another: the listing and the dNFT belong to an iNFT. See [The six steps](start.md).
