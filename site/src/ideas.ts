import type { PlayKind } from "../shared/hookplay.ts";

// Starts for visitors who do not know what to build. Each one says what the player does, how a round ends, and what a level changes.
export const IDEAS: [string, string][] = [
  ["Penguin Post", "A penguin delivers letters across melting ice. Each hop cracks a tile, so you must plan the route before the ice is gone. A level is a map of ice, letters and houses."],
  ["Sleepy Dragon", "Steal gold from a sleeping dragon. Move while it snores and freeze when it opens an eye. One wrong step and it breathes fire. A level is a cave with gold, and it says how lightly the dragon sleeps."],
  ["Night Baker", "You bake bread in the dark. Listen to the ovens and take each loaf out before it burns. Three burnt loaves end the night. A level sets how many ovens there are and how fast they bake."],
  ["Rooftop Cats", "A cat runs over the roofs at night and collects her kittens before the sun comes up. Jump the gaps, dodge the pigeons and never fall. A level is a street of roofs."],
  ["Tiny Trains", "Draw tracks so that every tiny train reaches the station of its colour before two of them crash. A level is a map with trains and stations."],
  ["Moon Miner", "Dig for crystals on the moon before your air runs out. Deeper crystals are worth more, but you need air for the way back. A level is a cave with rocks, crystals and pockets of air."],
  ["Paper Racer", "Fly a paper plane through a messy office. Fans lift you, coffee sinks you, and one crash ends the flight. A level is a track through rooms."],
  ["Castle Catapult", "Knock down a cardboard castle with as few shots as you can. Choose the angle and the power, and watch it fall. When the stones are used up, the round is over. A level is a castle made of blocks."],
  ["Submarine Taxi", "Pick up fish and bring them to their stops before they lose patience. Fight the currents, dodge the mines and watch your air. A level is a reef with stops."],
  ["Ghost Movers", "Two ghosts carry furniture out of a house while people sleep. Every bump makes noise, and when somebody wakes up, the round is over. A level is a house with sleepers and furniture."],
  ["Robot Janitor", "A tiny robot cleans a space station. What it has washed is slippery, so plan your way before you get stuck. A level is a room with dirt, doors and walls."],
  ["Gravity Garden", "Turn the whole world to roll seeds into the soil. Thorns pop them, and you have only a few turns. A level is a maze with seeds, soil and thorns."],
  ["Kite Storm", "Fly a kite through a storm. Ride the gusts, collect the stars and stay away from the lightning. A level sets the wind, the clouds and how long the storm lasts."],
  ["Ghost Ships", "You guard a lighthouse. Turn the beam and sink the ghost ships before they reach the rocks. A level sets the waves of ships and how fast they come."],
];

/** Worlds for the games that are only a v4 hook (shared/hookplay.ts). */
export const WORLDS: Record<PlayKind, [string, string][]> = {
  tug: [["Cats vs Dogs", "Cats pull on the left and dogs pull on the right, over a muddy puddle in a garden. The losers fall in."], ["Sun vs Moon", "The sun and the moon pull on the sky. Day and night move over a small sleeping town."], ["Pirates vs Mermaids", "Two crews fight for a treasure chest on a rope between a ship and a reef."]],
  boss: [["Sleepy Volcano", "A grumpy volcano woke up too early. Villagers throw snowballs into its two craters to put it back to sleep."], ["Broccoli King", "A giant broccoli rules the kitchen. Forks and spoons fight it, and it hides behind two pot lids."], ["Robot Kraken", "A rusty robot kraken holds the harbour. Fishermen throw water balloons at its open side."]],
  fires: [["Last Lighthouse", "Two lighthouses guard a bay on a stormy night. Feed both lamps with oil until the ships are home."], ["Campfire Bears", "Two bear families share a cold valley. Keep both campfires burning until the sun comes up."], ["Rocket Engines", "A small rocket has two engines and needs both to reach the moon. Shovel coal into each of them."]],
  boat: [["Wobbly Ark", "All animals stand on one small ark. They run to the left and to the right to balance it in the storm."], ["Penguin Raft", "Penguins ride an ice floe home. Big waves tip it, and nobody wants to get wet."], ["Cake Delivery", "A waiter on a unicycle carries a very tall cake through a windy street."]],
  last: [["King of the Couch", "A family fights for the best place on the couch before the film starts. Everybody throws the last one off."], ["Hot Throne", "Frogs jump on a golden lily pad in the middle of a pond. Only one fits on it."], ["Dragon Egg", "Little dragons steal a warm egg from each other. Who holds it when it hatches gets a friend."]],
  toy: [["Bubble Wrap", "A huge sheet of bubble wrap. Each press pops a bubble with a loud pop, and sometimes a tiny frog jumps out of it and waves."], ["Cat and Cucumber", "A cat sits on a sofa. Each press puts a cucumber behind it, and the cat jumps in a different silly way every time."], ["Rubber Duck Cannon", "A cannon shoots rubber ducks over a bathtub. They splash, squeak and pile up, and many players together make a duck flood."]],
  teams: [["Pizza War", "Pineapple fans against pineapple haters. Each move throws a slice or takes one off, over one giant pizza, and the crowd boos."], ["Paint the Town", "A red team and a blue team throw paint at the same small town. Each move colours another house."]],
  goal: [["Sandwich Tower", "Everybody builds one giant sandwich for a sleeping giant. One move adds cheese, the other adds bread, before he wakes up."], ["Rocket to the Moon", "Pepes build a rocket together. One move screws on a part, the other brings fuel, before the launch window closes."]],
};
