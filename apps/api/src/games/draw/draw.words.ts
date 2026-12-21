import type { DrawDifficulty } from '@bitlobby/contracts/games/draw';

// PlayBits' own word list for Draw & Guess: everyday, family-friendly English
// things that can be drawn. Grouped by how hard they are to draw and guess.

const EASY = `
lime melon kiwi berry nut bean pea olive salt sugar tea juice yogurt cereal muffin bagel biscuit
jelly gum chips fries taco sushi omelet sausage bacon steak
ox mule donkey llama bull hare toad newt eel clam oyster jelly moth fly wasp beetle cricket gnat
crow dove hawk duckling gull robin finch swallow ostrich emu yak bison buffalo lynx otter beaver
mole badger hedgehog skunk raccoon weasel walrus orca narwhal squid starfish shrimp lobster
pond creek field farm barn hut cabin palace temple church mosque tower city town street park zoo
shop market bank farmhouse lighthouse windmill well
drum harp horn bugle banjo
bowl mug glass tray lid jug teapot cushion shelf drawer cupboard closet hanger cot crib
hook rope chain wire net bag sack purse box crate barrel
hose tap pipe fan heater vent switch plug cord
van jeep cart wagon sled raft canoe kayak yacht jet glider
mitten sandal slipper vest hood apron tie bow badge medal
chess dice card domino marble yoyo top kite whistle rattle
mask cape wand broom
toe heel chin cheek lip tongue neck shoulder elbow wrist hip back belly
oval star heart diamond cube cone cylinder spiral zigzag
sunflower lily ivy vine moss fern log stump twig

apple banana cherry grape lemon orange pear peach plum strawberry watermelon pineapple carrot potato tomato
corn onion pumpkin mushroom pepper egg bread cheese butter milk cookie cake pie pizza sandwich burger
hotdog donut cupcake candy lollipop popcorn soup salad rice noodle pancake waffle toast jam honey
cat dog fish bird cow pig horse sheep goat duck chicken rabbit mouse frog turtle snake lion tiger bear
monkey elephant giraffe zebra panda koala fox wolf deer owl penguin dolphin whale shark crab octopus
snail bee ant spider butterfly ladybug worm bat squirrel camel kangaroo hippo rhino seal parrot swan
sun moon star cloud rain snow rainbow tree flower leaf grass bush mountain river lake sea beach island
sand rock hill volcano desert forest cave wave fire ice wind storm lightning
house door window roof wall floor stairs chair table bed sofa lamp clock mirror rug pillow blanket
cup plate bowl spoon fork knife pan pot kettle fridge oven sink bath shower towel soap toothbrush comb
key lock box bag basket bucket bottle jar can candle bell flag kite ball balloon doll robot puzzle block
car bus train plane boat ship bike truck rocket tractor taxi helicopter scooter wheel road bridge
hat cap shoe sock boot glove scarf shirt dress skirt coat jacket button zipper belt ring necklace crown
glasses watch umbrella wallet backpack
book pen pencil crayon paper scissors glue ruler eraser chalk desk school bag notebook
phone computer camera television radio guitar drum piano violin trumpet flute
hand foot eye ear nose mouth tooth hair arm leg finger thumb knee heart smile face head
circle square triangle line dot arrow cross number letter
bed bench fence gate garden pool tent ladder shovel rake hammer nail saw axe
snowman sandcastle igloo castle tower pyramid
heart star moon spoon cloud sock goose hen chick puppy kitten pony calf lamb piglet
nest web shell feather bone paw tail horn wing beak claw
leaf acorn pine cactus palm rose tulip daisy sunflower seed root
`;

const MEDIUM = `
alligator anteater armadillo baboon beaver bloodhound bullfrog buzzard chimpanzee cobra condor
cougar coyote crane dachshund dalmatian falcon ferret gazelle gerbil grizzly hyena jaguar
ladybug leopard lobster mongoose mussel octopus orangutan pufferfish python reindeer salmon
sardine stallion termite tarantula vulture wombat
accordion bagpipes clarinet harmonica kazoo maracas tuba ukulele
anvil barometer blowtorch chisel crowbar drill funnel lever pliers pulley screwdriver sledgehammer
tweezers wrench
bathroom bedroom attic basement balcony chimney corridor driveway mailbox porch skylight
apartment bungalow castle chapel courthouse dormitory hospital hotel igloo lighthouse motel
observatory pagoda prison skyscraper stable warehouse
backhoe bulldozer cablecar camper caravan crane dumptruck excavator hovercraft limousine
minibus motorboat paddleboat pickup sidecar snowmobile steamroller streetcar tank tram
bandana beanie beret blazer bonnet cardigan clogs corset fedora gown hoodie jumpsuit kimono
leggings loafers overalls parka poncho sneakers stockings sweater turban
archer astronomer athlete baker barber butcher cheerleader clown dancer doctor drummer electrician
farmer firefighter gardener janitor jeweler judge lawyer librarian mechanic miner painter
pharmacist plumber policeman postman sculptor singer surgeon tailor waitress
avocado artichoke asparagus beetroot cabbage celery chili coconut cranberry fig grapefruit
lettuce lychee nectarine papaya parsnip persimmon pomegranate rhubarb spinach squash turnip zucchini
baguette brownie burrito cheesecake croissant cupcake dumpling lasagna meatball nacho omelette
pancakes popsicle pudding quesadilla ravioli sandwich smoothie spaghetti tortilla
badminton boxing canoeing cricket curling cycling darts diving fencing golf hurdles javelin
karate lacrosse rowing rugby sailing skating skiing snowboarding softball sumo surfing wrestling

airport ambulance anchor angel ankle apron aquarium armchair astronaut avocado backyard bagpipe bakery
bamboo bandage barbecue barn baseball basketball bathtub battery beard beehive belt binoculars birthday
blender blizzard blueberry bonfire bookshelf boomerang bowtie bracelet broccoli broom bubble bulldozer
cabin cactus calculator calendar campfire canoe carousel cartoon cashier catapult caterpillar cauliflower
ceiling cello chain chandelier cheetah chef chimney chopsticks cinema circus cliff climber coconut
compass cookbook cowboy crocodile cucumber curtain cyclist dentist detective diamond dinosaur dishwasher
diver dragon dragonfly drawbridge dumpling eagle earring easel eclipse elbow engine envelope escalator
eyebrow factory farmer ferris fireplace firefighter fireworks fisherman flamingo flashlight florist
football fountain frying galaxy garage garlic gingerbread glacier gladiator globe goalkeeper goldfish
gorilla grandfather grasshopper greenhouse guitarist hairbrush hamster hammock harbor harp hedgehog
helmet highway hiker hockey honeycomb hourglass hurricane iceberg jellyfish jigsaw jogger juggler
kangaroo kayak ketchup keyboard kingdom kiwi knight koala ladle lantern laptop lawnmower lemonade
library lifeguard lighthouse lizard lobster magician magnet mailbox mammoth mango map marshmallow
mask mermaid microphone microscope microwave milkshake minivan mittens mole mosquito motorcycle muffin
museum necktie newspaper ninja nurse oasis orchestra ostrich otter paintbrush pajamas palace parachute
parade passport peacock pelican penguin pharmacy photographer picnic pilot pinecone pirate pizzeria
planet platypus playground plumber polar popsicle porcupine postcard pretzel printer puddle puppet
quilt raccoon racetrack raincoat reindeer restaurant rhinoceros robber rollerblade rooster sailboat
sailor satellite saxophone scarecrow scientist scorpion seahorse seesaw shadow shampoo shipwreck
sidewalk skateboard skeleton skier skunk skyscraper sled sleeping slide slipper snorkel snowball
snowflake soldier spaceship spaghetti sparrow spatula stadium starfish statue stethoscope stingray
stopwatch submarine suitcase sunglasses sunrise sunset superhero surfboard sushi swing swordfish
tablet tadpole teacher teapot telescope tennis thermometer thunder tiara toaster toolbox tornado
tortoise toucan treasure treehouse trophy trumpet tugboat tunnel turkey tuxedo unicorn vacuum vampire
vase vegetable volleyball waiter walrus wand wardrobe waterfall weightlifter wheelbarrow whistle wig
windmill wizard woodpecker xylophone yacht yoyo zookeeper
apron backpacker ballerina banjo bathrobe beanstalk bicycle birdhouse blacksmith blanket bobsled
bowling bubblegum bunkbed butterfly candlestick canyon carpenter cassette cauldron chameleon checkers
chessboard chipmunk cobweb cockpit comet conductor coral cottage crayfish cupboard daisy dandelion
doghouse dollhouse doorbell drumstick dustpan earmuffs eggplant elevator fairy feather fencing ferry
fingerprint firetruck flagpole flipper fog forklift fossil frisbee garden gecko genie geyser goblin
gondola grapes gravy hailstorm handshake headphones heron hopscotch hula iguana inventor jackhammer
jetpack jukebox kitchen ladybird lasso lemur lollipop mailman manatee mansion marathon meadow meteor
minotaur monocle moose moth mountain mug mushroom nachos noodles nutcracker oven owl paddle pancake
panther parrot peanut pencil pigeon pillowcase pinwheel pizza plateau pogo pond pottery projector
pyramid quicksand radish rattlesnake recipe referee robin rocket rowboat ruler saddle salamander
sandal sandpaper scooter seagull sheriff shovel shrimp sketch skylight sloth smoothie snail sombrero
sprinkler squid stapler stork strawberry stroller sundae swan swimmer taco tambourine tent tiger
toothpaste tractor trampoline trapeze tricycle tulip turtle typewriter umpire violin volcano waffle
wagon walnut warthog watermelon weathervane whale wheel wolf yak zebra zipper
`;

const HARD = `
architect archaeologist auctioneer babysitter beekeeper bricklayer cartographer comedian
astronomy biology geography mathematics geology meteorology
applause blackout bloodstream breakfast bulletin bystander candlelight checkmate cheerful
classroom clockwise coastline cobblestone comeback countdown courtyard crossroads daylight
dodgeball doorstep downhill driftwood eyewitness feedback fingertip firefly fireside flagship
flowerbed footprint forehead framework freezer frostbite gatekeeper gingerbread goldmine
grandstand grassland guidebook hailstone handwriting headlight heartbeat highlight homesick
hometown honeymoon housewarming iceberg jackpot kickoff lamppost landmark lifeboat lifetime
limelight lookout lunchbox mainland marketplace meanwhile midnight milestone moonlight network
newsflash nickname nightfall notebook offside outbreak overboard overtime pathway peppermint
pickup pinpoint playtime pocketknife quarterback rainforest rattlesnake riverbank roadblock
rooftop runway safeguard sandstorm scoreboard seashore sharpshooter shoelace showtime sidekick
skydiving snapshot snowplow soundtrack spacewalk speedboat springtime stagecoach starlight
stopwatch storyboard sunflower sunshine sweatshirt tablecloth teardrop thumbtack timetable
toothache trademark trailblazer turntable underdog undercover upstairs uproar warpath
watchtower waterproof weekend whirlwind windstorm wishbone workbench

acrobat avalanche backflip balance bankrupt blindfold blueprint bodyguard bookworm brainstorm
camouflage carnival celebrity champion chemistry choreographer cliffhanger clockwork commute compost
constellation construction coronation crossword daydream deadline delivery democracy detour
dictionary dimension disguise documentary dreamcatcher earthquake echo electricity embarrassed
encyclopedia equator evaporate exhausted expedition explosion fairytale fashion festival fireproof
flashback forecast fortune freedom friendship frostbite generator gravity greenhouse gymnastics
habitat hallway handcuffs harvest headache heatwave hibernate hieroglyphics homework horizon
hypnotize imagination invisible jetlag journey jungle karaoke kingdom labyrinth landslide laughter
leftovers lullaby magnifying marathon masquerade migration millionaire mirage moonwalk mosaic
museum mystery nightmare nostalgia orbit origami overflow pantomime paradise password pendulum
periscope photosynthesis pickpocket pilgrim pinball pirate playlist pollution postcard punchline
quarantine quicksand recycling reflection relay rescue retirement reunion rhythm robbery rollercoaster
sabotage scavenger seasick selfie shadow puppet shipwreck shortcut silhouette sleepwalk slingshot
snowstorm solar souvenir spotlight stampede stargazing stethoscope storyteller submarine sunburn
surprise suspension swamp symphony tailgate teamwork telepathy thunderstorm tightrope timeline
toolbox tornado tradition traffic jam treadmill tsunami tug of war tumbleweed underground unicycle
vacation ventriloquist vertigo village voyage waterpark wavelength whirlpool wildfire wilderness
windshield wingspan wonderland workshop yesterday zero gravity
alarm clock birthday cake bus stop campfire song candy cane car wash chocolate chip cotton candy
cuckoo clock fire drill fishing rod flower pot fruit salad hot air balloon ice cream ice skating
jack in the box lemon tree light bulb magic trick mountain bike paper plane peanut butter
picnic basket polar bear potato chip rain boots rubber duck sand dune sea turtle snow globe
space station spider web swimming pool table tennis teddy bear tooth fairy traffic light
treasure map water slide wind chime
`;

function parse(list: string, phrases: readonly string[]): string[] {
  let rest = ` ${list.replace(/\s+/g, ' ')} `;
  const found: string[] = [];
  for (const phrase of phrases) {
    if (rest.includes(` ${phrase} `)) {
      found.push(phrase);
      rest = rest.replace(` ${phrase} `, ' ');
    }
  }
  return [...found, ...rest.trim().split(' ')].filter(Boolean);
}

const PHRASES = [
  'shadow puppet', 'traffic jam', 'tug of war', 'zero gravity', 'alarm clock', 'birthday cake', 'bus stop',
  'campfire song', 'candy cane', 'car wash', 'chocolate chip', 'cotton candy', 'cuckoo clock', 'fire drill',
  'fishing rod', 'flower pot', 'fruit salad', 'hot air balloon', 'ice cream', 'ice skating', 'jack in the box',
  'lemon tree', 'light bulb', 'magic trick', 'mountain bike', 'paper plane', 'peanut butter', 'picnic basket',
  'polar bear', 'potato chip', 'rain boots', 'rubber duck', 'sand dune', 'sea turtle', 'snow globe',
  'space station', 'spider web', 'swimming pool', 'table tennis', 'teddy bear', 'tooth fairy', 'traffic light',
  'treasure map', 'water slide', 'wind chime',
];

// Single words that only make sense with a partner are dropped (e.g. "ferris" without "wheel").
const DROP = new Set(['ferris', 'frying', 'polar', 'sleeping', 'pogo', 'hula', 'magnifying', 'solar']);

function build(): Record<DrawDifficulty, string[]> {
  const seen = new Set<string>();
  const unique = (list: string[]) => list.filter((w) => !DROP.has(w) && !seen.has(w) && (seen.add(w), true));
  // Hard first so the phrases land there; easy words win over medium duplicates.
  const hard = unique(parse(HARD, PHRASES));
  const easy = unique(parse(EASY, []));
  const medium = unique(parse(MEDIUM, []));
  return { easy, medium, hard };
}

export const DRAW_WORDS: Readonly<Record<DrawDifficulty, readonly string[]>> = build();
