import type { ContentItem, RoutineStep } from './types'

/**
 * Karnataka content set. The `glyph` is a stand-in so the prototype runs with no
 * image files. Before the presentation, swap each glyph for a real photograph
 * (team photos first, then Wikimedia Commons with the licence credited).
 */
export const CONTENT: ContentItem[] = [
  // Food
  { id: 'ragi', category: 'food', kn: 'ರಾಗಿ ಮುದ್ದೆ', en: 'Ragi mudde', glyph: '🍚' },
  { id: 'idli', category: 'food', kn: 'ಇಡ್ಲಿ', en: 'Idli', glyph: '🍥' },
  { id: 'coffee', category: 'food', kn: 'ಕಾಫಿ', en: 'Filter coffee', glyph: '☕' },
  { id: 'banana', category: 'food', kn: 'ಬಾಳೆಹಣ್ಣು', en: 'Banana', glyph: '🍌' },
  { id: 'coconut', category: 'food', kn: 'ತೆಂಗಿನಕಾಯಿ', en: 'Coconut', glyph: '🥥' },
  { id: 'mango', category: 'food', kn: 'ಮಾವಿನಹಣ್ಣು', en: 'Mango', glyph: '🥭' },
  // Festival
  { id: 'deepa', category: 'festival', kn: 'ದೀಪ', en: 'Lamp', glyph: '🪔' },
  { id: 'rangoli', category: 'festival', kn: 'ರಂಗೋಲಿ', en: 'Rangoli', glyph: '🌸' },
  { id: 'drum', category: 'festival', kn: 'ತಮಟೆ', en: 'Drum', glyph: '🪘' },
  { id: 'garland', category: 'festival', kn: 'ಹೂವಿನ ಹಾರ', en: 'Garland', glyph: '💐' },
  // Place
  { id: 'temple', category: 'place', kn: 'ದೇವಸ್ಥಾನ', en: 'Temple', glyph: '🛕' },
  { id: 'field', category: 'place', kn: 'ಗದ್ದೆ', en: 'Paddy field', glyph: '🌾' },
  { id: 'bus', category: 'place', kn: 'ಬಸ್ಸು', en: 'Bus', glyph: '🚌' },
  { id: 'house', category: 'place', kn: 'ಮನೆ', en: 'House', glyph: '🏠' },
  // Household
  { id: 'pot', category: 'household', kn: 'ಕೊಡ', en: 'Water pot', glyph: '🫙' },
  { id: 'radio', category: 'household', kn: 'ರೇಡಿಯೋ', en: 'Radio', glyph: '📻' },
  { id: 'umbrella', category: 'household', kn: 'ಛತ್ರಿ', en: 'Umbrella', glyph: '☂️' },
  { id: 'chair', category: 'household', kn: 'ಕುರ್ಚಿ', en: 'Chair', glyph: '🪑' },
  { id: 'spectacles', category: 'household', kn: 'ಕನ್ನಡಕ', en: 'Spectacles', glyph: '👓' },
  { id: 'clock', category: 'household', kn: 'ಗಡಿಯಾರ', en: 'Clock', glyph: '🕰️' },
  // Animal
  { id: 'cow', category: 'animal', kn: 'ಹಸು', en: 'Cow', glyph: '🐄' },
  { id: 'parrot', category: 'animal', kn: 'ಗಿಣಿ', en: 'Parrot', glyph: '🦜' },
  { id: 'dog', category: 'animal', kn: 'ನಾಯಿ', en: 'Dog', glyph: '🐕' },
  { id: 'elephant', category: 'animal', kn: 'ಆನೆ', en: 'Elephant', glyph: '🐘' },
  { id: 'hen', category: 'animal', kn: 'ಕೋಳಿ', en: 'Hen', glyph: '🐔' },
  // People
  { id: 'doctor', category: 'people', kn: 'ವೈದ್ಯರು', en: 'Doctor', glyph: '🧑‍⚕️' },
  { id: 'child', category: 'people', kn: 'ಮೊಮ್ಮಗು', en: 'Grandchild', glyph: '👶' },
  { id: 'farmer', category: 'people', kn: 'ರೈತ', en: 'Farmer', glyph: '🧑‍🌾' },
  // Nature
  { id: 'sun', category: 'nature', kn: 'ಸೂರ್ಯ', en: 'Sun', glyph: '🌞' },
  { id: 'rain', category: 'nature', kn: 'ಮಳೆ', en: 'Rain', glyph: '🌧️' },
  { id: 'tree', category: 'nature', kn: 'ಮರ', en: 'Tree', glyph: '🌳' },
  { id: 'flower', category: 'nature', kn: 'ಹೂವು', en: 'Flower', glyph: '🌺' },
]

export const ROUTINE: RoutineStep[] = [
  { id: 'wake', kn: 'ಏಳುವುದು', en: 'Wake up', glyph: '🌅', hour: 6 },
  { id: 'coffee', kn: 'ಕಾಫಿ ಕುಡಿಯುವುದು', en: 'Drink coffee', glyph: '☕', hour: 7 },
  { id: 'pooja', kn: 'ಪೂಜೆ', en: 'Pooja', glyph: '🪔', hour: 8 },
  { id: 'breakfast', kn: 'ತಿಂಡಿ', en: 'Breakfast', glyph: '🍥', hour: 9 },
  { id: 'medicine', kn: 'ಮಾತ್ರೆ', en: 'Medicine', glyph: '💊', hour: 10 },
  { id: 'lunch', kn: 'ಊಟ', en: 'Lunch', glyph: '🍚', hour: 13 },
  { id: 'rest', kn: 'ವಿಶ್ರಾಂತಿ', en: 'Rest', glyph: '🛏️', hour: 15 },
  { id: 'walk', kn: 'ವಾಕಿಂಗ್', en: 'Walk', glyph: '🚶', hour: 17 },
  { id: 'dinner', kn: 'ರಾತ್ರಿ ಊಟ', en: 'Dinner', glyph: '🍛', hour: 20 },
]

export const KARNATAKA_DISTRICTS = [
  'Bagalkot', 'Ballari', 'Belagavi', 'Bengaluru Rural', 'Bengaluru Urban',
  'Bidar', 'Chamarajanagar', 'Chikkaballapur', 'Chikkamagaluru', 'Chitradurga',
  'Dakshina Kannada', 'Davanagere', 'Dharwad', 'Gadag', 'Hassan', 'Haveri',
  'Kalaburagi', 'Kodagu', 'Kolar', 'Koppal', 'Mandya', 'Mysuru', 'Raichur',
  'Ramanagara', 'Shivamogga', 'Tumakuru', 'Udupi', 'Uttara Kannada',
  'Vijayapura', 'Yadgir',
]
