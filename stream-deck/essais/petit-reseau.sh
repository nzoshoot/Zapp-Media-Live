# Un petit réseau local simulé, pour les essais : un Mac (.20), le PC du direct (.10) et un curieux (.66), branchés sur la même box.
# bash essais/petit-reseau.sh monte a 192.168.53      puis, à la fin :  bash essais/petit-reseau.sh demonte a
quoi=$1; n=$2; res=$3
for x in mac pc cur box; do ip netns del z$x-$n 2>/dev/null; done; [ "$quoi" = monte ] || exit 0
ip netns add zbox-$n; ip -n zbox-$n link add pont type bridge; ip -n zbox-$n link set pont up
for q in "mac 20" "pc 10" "cur 66"; do set -- $q
  ip netns add z$1-$n; ip link add eth0 netns z$1-$n type veth peer name $1 netns zbox-$n; ip -n zbox-$n link set $1 master pont; ip -n zbox-$n link set $1 up
  ip -n z$1-$n addr add $res.$2/24 dev eth0; ip -n z$1-$n link set lo up; ip -n z$1-$n link set eth0 up
done
echo "réseau $n prêt"
