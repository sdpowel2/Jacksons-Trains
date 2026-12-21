// The rolling stock a train can be made from.

export const CARS = {
  engine: { len: 60, label: 'Steam engine', steam: true },
  diesel: { len: 58, label: 'Diesel engine' },
  logs: { len: 46, label: 'Log wagon' },
  blocks: { len: 46, label: 'Toy block wagon' },
  coal: { len: 46, label: 'Coal wagon' },
  tanker: { len: 46, label: 'Tanker' },
  boxcar: { len: 46, label: 'Box car' },
  animals: { len: 46, label: 'Cow wagon' },
  coach: { len: 56, label: 'Passenger coach' },
  caboose: { len: 44, label: 'Caboose' },
};

export const CAR_ORDER = [
  'engine', 'diesel', 'logs', 'blocks', 'coal', 'tanker', 'boxcar', 'animals', 'coach', 'caboose',
];

export const DEFAULT_TRAIN = ['engine', 'logs', 'blocks'];
