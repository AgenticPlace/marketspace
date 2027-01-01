// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title  Fee — the BANKON φ fee, in one place
/// @notice Every fee formula in the agent economy, and nothing else. No storage, no treasury, no
///         routing: a library cannot hold funds, and keeping the arithmetic separate from the
///         recipients is what makes both auditable.
///
/// @dev THE FEE IS AN ADDEND, NOT A MULTIPLIER.
///
///      ```
///      place = 10^⌊log10(cost)⌋      the cost's LEADING digit place   (cost > 0)
///      fee   = place × φ/10          φ/10 = 0.161803398874989484…   (18 dp)
///      total = cost + fee
///      ```
///
///      THE LEADING-DIGIT RULE (operator decision, 2026-12-01). φ's digits start one decimal place
///      after the FIRST digit of the cost. The fee depends only on the cost's order of magnitude:
///      every cost with the same leading place pays the same fee, and one place up pays ten times.
///      cost 0.0013 ether (1.3e15) → fee 0.000161803398874989 → total 0.001461803398874989;
///      cost 0.0001 ether (1e14)   → fee 0.000016180339887498. On an exact power of ten the rule
///      and the old `cost × φ/10` agree to the wei; between powers of ten the rule is the smaller.
///      Integer form: `place = 1; while (cost / place >= 10) place *= 10;` then
///      `fee = (PHI_WAD * place) / (10 * WAD)` — `leadingPlace` and `goldenFee` below.
///
///      The distinction is not notation. The fee and the cost go to DIFFERENT RECIPIENTS — the cost
///      to the chain (gas) or to the registry (mint price), the fee to bankon.eth — so they are two
///      separately computed, separately routed line items. `BankonBatchWrapper.mintThrough` already
///      behaves this way: it forwards `contractFee` to the registry and keeps `fee` for the treasury.
///      A single scaled payment would collapse two recipients into one transfer and lose the split.
///
///      ORDERING RULE: multiply by PHI_WAD FIRST, divide by 10·WAD LAST. `PHI_WAD / (10 * WAD)` is
///      zero in integer math, and dividing early throws away the 18 decimals the whole design is
///      about. Lifted from cp2048/scientific_math.sol, which carries the same note.
///
///      PRECISION: two shipped implementations disagree, and both are kept here under distinct names.
///      `goldenFee` uses the 18-dp constant; `legacyPhiFee` uses the 4-significant-figure 1618/10000
///      of the DEPLOYED BankonBatchWrapper. On 0.001 ether they differ by ~3.4 gwei. The legacy value
///      is FROZEN BY DEPLOYMENT TOPOLOGY, not by preference: that wrapper is CREATE2-deployed with a
///      constants-only constructor precisely so its address is identical on every chain, so changing
///      the constant changes the initcode, changes the address, and breaks the hierarchy that leads
///      back to the origin. New contracts use `goldenFee`; nothing may "fix" the legacy one.
library Fee {
    /* ───── Constants ─────────────────────────────────────────────── */

    uint256 internal constant WAD = 1e18;

    /// φ = (1+√5)/2, 18 dp.
    uint256 internal constant PHI_WAD = 1_618033988749894848;

    /// φ/10 — the BANKON rate, 0.161803398874989484. Mirrors cp2048_constants.PHI_OVER_TEN_WAD.
    uint256 internal constant PHI_OVER_TEN_WAD = 161803398874989484;

    /// φ−1 = 1/φ = 0.618033988749894848 — the OVERLORD share of a fee, and the limit of F(k)/F(k+1).
    uint256 internal constant PHI_MINUS_ONE_WAD = 618033988749894848;

    /// The DEPLOYED BankonBatchWrapper approximation. Present for bit-exact parity only. FROZEN.
    uint256 internal constant GOLDEN_BPS_LEGACY = 1618;
    uint256 internal constant BPS_DENOM = 10000;

    /// 1/φ² ≈ 38.2% — the OVERSEER share where a chain has one. Routing lives in the caller.
    uint256 internal constant OVERSEER_BPS = 3820;

    /* ───── The canonical charge ──────────────────────────────────── */

    /// @notice The leading digit place of `cost`: the largest power of ten ≤ `cost` (1 for 1..9,
    ///         10 for 10..99, …). Zero for a zero cost.
    /// @dev The loop runs at most 77 times (10^77 is the largest power of ten in uint256) and
    ///      `place *= 10` cannot overflow: it only runs while `cost / place >= 10`, i.e. while
    ///      `place * 10 <= cost`.
    function leadingPlace(uint256 cost) internal pure returns (uint256 place) {
        if (cost == 0) return 0;
        place = 1;
        while (cost / place >= 10) place *= 10;
    }

    /// @notice The bankon.eth fee on a cost, by the LEADING-DIGIT RULE: `place × φ/10`, floored,
    ///         where `place` is the cost's leading digit place. Zero for a zero cost.
    /// @dev Reverts on overflow (Solidity ≥0.8) rather than wrapping: a silently wrapped fee is a
    ///      free mint. `PHI_WAD × place` overflows from place = 1e59, so a cost ≥ 1e59 wei is the only
    ///      input that can trip it.
    function goldenFee(uint256 cost) internal pure returns (uint256) {
        return (PHI_WAD * leadingPlace(cost)) / (10 * WAD);   // leadingPlace(0) = 0 → fee 0
    }

    /// @notice The fee across `sides` — 1 for same-chain, 2 for each side of a bridge, or the seat
    ///         count of a batch. Per-seat rather than flat, so a 3-seat batch is not overcharged and
    ///         a 500-seat one is not undercharged: the rule is applied to the PER-SIDE cost (never to
    ///         `cost × sides`, which would move the leading place and undercharge a large batch),
    ///         then multiplied by `sides` and floored ONCE.
    function goldenFeeSides(uint256 cost, uint256 sides) internal pure returns (uint256) {
        return (leadingPlace(cost) * sides * PHI_WAD) / (10 * WAD);
    }

    /// @notice What the payer sends: cost + fee. THE canonical charge.
    function goldenTotal(uint256 cost) internal pure returns (uint256) {
        return cost + goldenFee(cost);
    }

    /// @notice The fee plus the sub-unit remainder that flooring discarded, and the divisor it was
    ///         taken over. Chains with fewer than 18 decimals drop real value here (ALGO has 6, so
    ///         161.803… µALGO becomes 161 µALGO); a caller that must account for the difference can
    ///         record `remainder / divisor` rather than pretend it was zero.
    /// @dev We floor, never round up: the fee is charged on top of a cost the payer already owes, so
    ///      the house takes the loss on the sub-unit rather than the payer.
    function goldenFeeWithRemainder(uint256 cost)
        internal
        pure
        returns (uint256 fee, uint256 remainder, uint256 divisor)
    {
        divisor = 10 * WAD;
        uint256 num = leadingPlace(cost) * PHI_WAD;
        fee = num / divisor;
        remainder = num % divisor;
    }

    /* ───── The same number, the wrong shape ──────────────────────── */

    /// @notice `cost + place × φ/10` as one expression (the leading-digit rule; before 2026-12-01 this
    ///         was `cost × (1 + φ/10)` in one multiplication).
    /// @dev EQUAL to `goldenTotal` (within a wei: PHI_OVER_TEN_WAD drops φ's 19th digit), OPERATIONALLY
    ///      WRONG, and kept here named so that
    ///      nobody reinvents it by accident. It yields the total as a single number, which invites a
    ///      single transfer — and a single transfer cannot pay the chain and bankon.eth separately.
    ///      Use it for display or for a quote, never for settlement.
    function goldenTotalMultiplicativeForm(uint256 cost) internal pure returns (uint256) {
        return (cost * WAD + PHI_OVER_TEN_WAD * leadingPlace(cost)) / WAD;
    }

    /* ───── Legacy parity — frozen ────────────────────────────────── */

    /// @notice `cost × 1618/10000`, bit-exact with the deployed BankonBatchWrapper.
    /// @dev Do not "improve" this. See the contract-level note: its constant is load-bearing for a
    ///      CREATE2 address that must be identical on every chain.
    function legacyPhiFee(uint256 cost) internal pure returns (uint256) {
        return (cost * GOLDEN_BPS_LEGACY) / BPS_DENOM;
    }

    /* ───── Fibonacci ladder, by agency size ──────────────────────── */

    /// @notice F(k) — 0,1,1,2,3,5,8,… Reverts above k=90 (F(91) exceeds uint64 territory well before
    ///         any plausible agency size, and an unbounded loop here would be a gas trap).
    function fib(uint256 k) internal pure returns (uint256) {
        require(k <= 90, "Fee: fib index too large");
        if (k < 2) return k;
        uint256 a = 0;
        uint256 b = 1;
        for (uint256 i = 2; i <= k; i++) {
            (a, b) = (b, a + b);
        }
        return b;
    }

    /// @notice The size bucket of an agency of `n` agents: the largest k with F(k) ≤ n.
    ///         n = 1→2, 2→3, 3→4, 4→4, 5→5, 8→6, 13→7, 21→8, 34→9, 55→10.
    /// @dev Fibonacci buckets are the ladder because agency size is the axis being priced, and the
    ///      ratio between consecutive rungs converges to φ — the same curve the fee rate already
    ///      uses, sampled discretely instead of continuously.
    function fibIndex(uint256 n) internal pure returns (uint256 k) {
        if (n == 0) return 0;
        uint256 a = 0;
        uint256 b = 1;
        k = 1;
        while (b <= n) {
            (a, b) = (b, a + b);
            k++;
        }
        return k - 1;
    }

    /// @notice The fee for an agency of `seats`, before any ladder adjustment: `seats × place(seatCost)
    ///         × φ/10`, rounded ONCE at the end.
    /// @dev    This is the more accurate total, and it is NOT equal to `agencyFeePerSeatSum` — see
    ///         that function for the difference and who pays it.
    function agencyFee(uint256 seatCost, uint256 seats) internal pure returns (uint256) {
        return goldenFeeSides(seatCost, seats);
    }

    /// @notice The same agency priced seat by seat: `seats × goldenFee(seatCost)`, i.e.
    ///         `seats × floor(place(seatCost) × φ/10)`.
    /// @dev    Differs from `agencyFee` by up to `seats − 1` wei, because that one floors once and
    ///         this one floors per seat, and the gap always falls the SAME way: `agencyFee` is the
    ///         larger, so under it the payer pays the extra wei. Both are named because the choice is
    ///         real. This variant charges an agency exactly what the same agents would have cost if
    ///         minted one at a time — a property a participant can verify for themselves — and it is
    ///         the one consistent with this library flooring in the payer's favour everywhere else.
    ///         At 0.001 ether and 10 seats: 1618033988749894 vs 1618033988749890.
    function agencyFeePerSeatSum(uint256 seatCost, uint256 seats) internal pure returns (uint256) {
        return goldenFee(seatCost) * seats;
    }

    /// @notice Apply the size ladder to a fee, as a ratio of consecutive Fibonacci numbers.
    /// @param  fee   the unadjusted fee
    /// @param  num_k index of the numerator F(num_k)
    /// @param  den_k index of the denominator F(den_k)
    /// @dev    The DIRECTION is the caller's choice and is deliberately not baked in here:
    ///         `(k, k+1)` is a volume DISCOUNT converging to 1/φ = 0.618, `(k+1, k)` is a SURCHARGE
    ///         converging to φ. Pinning it is an operator decision, and a library is the wrong place
    ///         to make one silently. `fibIndex` gives k from the agency size.
    function fibLadder(uint256 fee, uint256 num_k, uint256 den_k) internal pure returns (uint256) {
        uint256 den = fib(den_k);
        require(den != 0, "Fee: zero denominator");
        return (fee * fib(num_k)) / den;
    }

    /* ───── Floors ────────────────────────────────────────────────── */

    /// @notice Never zero, never below the chain's floor. A fee that rounds to nothing on a cheap
    ///         chain is not a discount, it is a bug that makes the service free.
    function atLeast(uint256 fee, uint256 minWei) internal pure returns (uint256) {
        return fee < minWei ? minWei : fee;
    }
}
