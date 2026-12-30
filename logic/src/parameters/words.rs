use serde::{Deserialize, Serialize};
use std::str::FromStr;

use super::{
    GenerateRandomValues, ParameterError, arguments::arguments, populator::RandomNumberGenerator,
};

const DEFAULT_COUNT: usize = 2;
const MAX_COUNT: usize = 5;

#[rustfmt::skip]
const ADJECTIVES: [&str; 96] = [
    "able", "agile", "amber", "ample", "autumn", "azure", "basic", "bold", "brave", "breezy",
    "brief", "bright", "brisk", "bronze", "calm", "careful", "cheerful", "clean", "clear", "clever",
    "coastal", "cool", "copper", "coral", "cosmic", "cosy", "crisp", "curious", "daring", "eager",
    "early", "easy", "epic", "exact", "fair", "famous", "fancy", "fast", "fresh", "friendly",
    "gentle", "giant", "glad", "golden", "good", "grand", "green", "handy", "happy", "honest",
    "humble", "icy", "jolly", "keen", "kind", "large", "light", "lively", "lucky", "lunar",
    "mellow", "merry", "mighty", "modern", "neat", "nimble", "noble", "olive", "patient", "plucky",
    "polite", "proud", "quick", "quiet", "rapid", "ready", "royal", "rustic", "silent", "silver",
    "simple", "smart", "smooth", "snowy", "solar", "steady", "sunny", "swift", "tidy", "tiny",
    "vivid", "warm", "wild", "wise", "witty", "young",
];

#[rustfmt::skip]
const NOUNS: [&str; 96] = [
    "acorn", "anchor", "apple", "badger", "bamboo", "beacon", "bear", "beaver", "bison", "breeze",
    "brook", "canyon", "castle", "cedar", "cloud", "comet", "compass", "cactus", "crane", "creek",
    "dolphin", "dragon", "eagle", "ember", "falcon", "fern", "finch", "forest", "fox", "galaxy",
    "garden", "gecko", "glacier", "harbor", "hawk", "heron", "hill", "island", "jaguar", "kayak",
    "kestrel", "koala", "lagoon", "lantern", "lemur", "lion", "lizard", "llama", "lotus", "lynx",
    "maple", "meadow", "meteor", "moon", "moose", "mountain", "narwhal", "nebula", "ocean", "orca",
    "orchid", "otter", "owl", "panda", "panther", "pebble", "penguin", "pine", "planet", "puffin",
    "quail", "rabbit", "raven", "reef", "river", "robin", "rocket", "salmon", "seal", "sparrow",
    "spruce", "squid", "star", "stone", "summit", "swan", "tiger", "toucan", "tulip", "turtle",
    "valley", "walrus", "willow", "wolf", "wombat", "zebra",
];

/// A name which is easy to remember. ex. `?{@words}` can be `brave-otter`
///
/// The number of words can be changed, such as with `?{@words[3]}`
#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct WordsParameter {
    pub count: usize,
}

impl FromStr for WordsParameter {
    type Err = ParameterError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let count = match arguments(s, "@words")? {
            None => DEFAULT_COUNT,
            Some(count) => count
                .parse()
                .ok()
                .filter(|count| (1..=MAX_COUNT).contains(count))
                .ok_or(ParameterError::InvalidWordCount(MAX_COUNT))?,
        };
        Ok(Self { count })
    }
}

impl GenerateRandomValues for WordsParameter {
    fn generate_random_value(&self, rng: &mut dyn RandomNumberGenerator) -> String {
        let mut choose = |words: &[&'static str]| -> &'static str {
            words[rng.generate_range(0, words.len() as i32 - 1) as usize]
        };
        let mut words: Vec<&str> = Vec::new();
        while words.len() + 1 < self.count {
            let adjective = choose(&ADJECTIVES);
            if !words.contains(&adjective) {
                words.push(adjective);
            }
        }
        words.push(choose(&NOUNS));
        words.join("-")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::rngs::ThreadRng;

    #[test]
    fn test_generate_value() {
        for (input, count) in [("?{@words}", 2), ("?{@words[1]}", 1), ("?{@words[5]}", 5)] {
            let words = WordsParameter::from_str(input).unwrap();
            for _ in 0..200 {
                let value = words.generate_random_value(&mut ThreadRng::default());
                let parts: Vec<_> = value.split('-').collect();
                assert_eq!(parts.len(), count, "{value}");
                assert!(NOUNS.contains(&parts[count - 1]));
                assert!(value.chars().all(|c| c.is_ascii_lowercase() || c == '-'));
            }
        }
        for input in ["?{@words[0]}", "?{@words[6]}", "?{@words[a]}", "?{words}"] {
            assert!(WordsParameter::from_str(input).is_err(), "{input}");
        }
    }

    #[test]
    fn test_words_are_unique() {
        for mut words in [ADJECTIVES.to_vec(), NOUNS.to_vec()] {
            let count = words.len();
            words.sort();
            words.dedup();
            assert_eq!(words.len(), count);
        }
        // ex. `coral-coral`
        assert!(!ADJECTIVES.iter().any(|word| NOUNS.contains(word)));
    }
}
