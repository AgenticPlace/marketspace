# thot-v3-use.sh: THOT v3 in use on a local copy. Sourced by rehearse-suite.sh; uses its tx/refused/is helpers.
#   thot_v3_use <name> <THOT> <iNFT> <Evolution> <Attributes> <agent id> <agent holder> <buyer> <platform> <THlNK>
A_SIG='(bytes32,uint8,uint8,uint8,uint32[4],bytes32,bytes32,uint256,uint256,bytes32,address,uint96,uint16,address,string)'
Z32=0x0000000000000000000000000000000000000000000000000000000000000000; Z20=0x0000000000000000000000000000000000000000
anchor_of() { echo "($1,0,${2:-0},1,[8,8,8,0],$Z32,$Z32,0,0,$Z32,$Z20,0,500,$Z20,\"ar://rehearsal\")"; }
thot_v3_use() {
  local N=$1 TH=$2 NF=$3 EV=$4 AT=$5 ID=$6 H=$7 B=$8 PL=$9 LK=${10} GP PAY FE ST ACCT IMPL R6551 RT RM MEM SALE DUE P0 A0 PRICE=1000000000000000000
  is "$N: the THOT platform payee is bankon.eth" "$(cast call $TH 'platform()(address)' --rpc-url $R | lc)" "$(echo $PL | lc)"
  is "$N: THOT's gas-price floor is the Agency's" "$(cast call $TH 'GAS_PRICE_FLOOR()(uint256)' --rpc-url $R | num)" "$(j "d['launch']['$CID']['gasPriceFloorWei']")"
  # the φ fee worked out here, apart from the contract: φ's digits one decimal place after the first digit of the gas cost
  phi() { python3 -c "c=$1*$2; print(1618033988749894848*10**(len(str(c))-1)//10**19)"; }
  GP=$(python3 -c "print(max($(cast gas-price --rpc-url $R), int('$(j "d['launch']['$CID']['gasPriceFloorWei']")'))*3)"); PAY="--legacy --gas-price $GP"
  ACCT=$(cast call $AT 'accountOf(uint256)(address)' $ID --rpc-url $R); R6551=$(cast call $AT 'registry()(address)' --rpc-url $R); IMPL=$(cast call $AT 'accountImplementation()(address)' --rpc-url $R)
  tx $R6551 'createAccount(address,bytes32,uint256,address,uint256)' $IMPL $Z32 $CID $NF $ID --from $H --gas-limit 400000 >/dev/null
  RM=$(cast keccak "memory-$CID"); MEM=$(cast call $TH 'idOf(address,address,bytes32,bytes32,bytes32,bytes32)(uint256)' $H $H $RM $Z32 $Z32 $Z32 --rpc-url $R | num)
  echo "     anchor into the agent's account: $(tx $TH "anchor(address,$A_SIG)" $ACCT "$(anchor_of $RM)" --from $H --gas-limit 1200000) gas"
  is "$N: the agent's account holds the THOT, with no role needed" "$(cast call $TH 'ownerOf(uint256)(address)' $MEM --rpc-url $R | lc)" "$(echo $ACCT | lc)"
  is "$N: the THOT is an array of 512" "$(cast call $TH 'cellsOf(uint256)(uint256)' $MEM --rpc-url $R | num)" 512
  echo "     evolve from it: $(tx $EV 'evolve(uint256,(bytes32,string,bytes32,uint256,bytes32),uint256,bytes)' $ID "($(cast keccak "evolved-$CID"),\"ar://v1\",$Z32,$MEM,$Z32)" 0 0x --from $H --gas-limit 1200000) gas"
  is "$N: the evolution is recorded" "$(cast call $EV 'versionCount(uint256)(uint256)' $ID --rpc-url $R 2>/dev/null | num || true)" 1
  RT=$(cast keccak "for-sale-$CID"); SALE=$(cast call $TH 'idOf(address,address,bytes32,bytes32,bytes32,bytes32)(uint256)' $H $H $RT $Z32 $Z32 $Z32 --rpc-url $R | num)
  tx $TH "anchor(address,$A_SIG)" $H "$(anchor_of $RT)" --from $H --gas-limit 1200000 >/dev/null
  is "$N: a THOT does not move unpaid" "$(refused $TH 'transferFrom(address,address,uint256)' $H $B $SALE --from $H --gas-limit 300000)" refused
  is "$N: a move priced at nothing still owes the fee" "$(refused $TH 'payRoyalty(uint256,uint256)' $SALE 0 --from $H --gas-limit 300000)" refused
  tx $TH 'setPrice(uint256,uint256)' $SALE $PRICE --from $H --gas-limit 200000 >/dev/null
  is "$N: buying without the fee is refused" "$(refused $TH 'buy(uint256,uint256)' $SALE $PRICE --value $PRICE $PAY --from $B --gas-limit 500000)" refused
  P0=$(cast call $TH 'balanceDue(address)(uint256)' $PL --rpc-url $R | num)
  echo "     buy: $(tx $TH 'buy(uint256,uint256)' $SALE $PRICE --value ${PRICE}0 $PAY --from $B --gas-limit 500000) gas, with far too much sent"
  FE=$(phi 120000 $GP)
  is "$N: the buyer holds it" "$(cast call $TH 'ownerOf(uint256)(address)' $SALE --rpc-url $R | lc)" "$(echo $B | lc)"
  is "$N: bankon.eth is owed the φ fee on the gas, $FE" "$(python3 -c "print($(cast call $TH 'balanceDue(address)(uint256)' $PL --rpc-url $R | num)-$P0)")" "$FE"
  is "$N: the contract holds exactly what it owes, so the rest came back" "$(cast balance $TH --rpc-url $R)" "$(python3 -c "print($(cast call $TH 'balanceDue(address)(uint256)' $PL --rpc-url $R | num)+$(cast call $TH 'balanceDue(address)(uint256)' $H --rpc-url $R | num))")"
  tx $TH 'withdraw(address)' $PL --from $PL --gas-limit 200000 >/dev/null
  is "$N: bankon.eth withdrew the fee" "$(cast call $TH 'balanceDue(address)(uint256)' $PL --rpc-url $R | num)" 0

  # THlNK: collect two THOTs, link them, sell the collection; both authors are paid
  is "$N: THlNK reads this THOT" "$(cast call $LK 'thot()(address)' --rpc-url $R | lc)" "$(echo $TH | lc)"
  echo "     make a THlNK of two THOTs: $(tx $LK 'create(address,string,uint96,uint16,uint256[])' $B 'rehearsal' 0 200 "[$MEM,$SALE]" --from $B --gas-limit 1500000) gas"
  tx $LK 'link(uint256,(uint8,uint8,uint8,uint16)[])' 1 '[(0,1,1,9000)]' --from $B --gas-limit 400000 >/dev/null
  is "$N: the THlNK collects two THOTs, linked" "$(cast call $LK 'linkCount(uint256)(uint256)' 1 --rpc-url $R | num)" 1
  is "$N: a THlNK does not move unpaid" "$(refused $LK 'transferFrom(address,address,uint256)' $B $H 1 --from $B --gas-limit 400000)" refused
  tx $LK 'setPrice(uint256,uint256)' 1 $PRICE --from $B --gas-limit 400000 >/dev/null
  ST=$(cast call $LK 'stateOf(uint256)(bytes32)' 1 --rpc-url $R)
  is "$N: buying a THlNK whose contents changed is refused" "$(refused $LK 'buy(uint256,bytes32,uint256)' 1 $(cast keccak other) $PRICE --value ${PRICE}0 --from $H --gas-limit 900000)" refused
  echo "     buy the THlNK: $(tx $LK 'buy(uint256,bytes32,uint256)' 1 $ST $PRICE --value ${PRICE}0 $PAY --from $H --gas-limit 900000) gas"
  is "$N: the THlNK changed hands" "$(cast call $LK 'ownerOf(uint256)(address)' 1 --rpc-url $R | lc)" "$(echo $H | lc)"
  is "$N: bankon.eth is owed the φ fee on the THlNK's gas" "$(cast call $LK 'balanceDue(address)(uint256)' $PL --rpc-url $R | num)" "$(phi 182000 $GP)"
  is "$N: the author of both THOTs is owed 5%" "$(cast call $LK 'balanceDue(address)(uint256)' $H --rpc-url $R | num)" "$(python3 -c "print($PRICE*5//100)")"
}
