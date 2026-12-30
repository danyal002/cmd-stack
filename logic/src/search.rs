//! Matching and ranking of commands for a search query
//!
//! A query is split on whitespace and every term has to match, in any order. If no command
//! matches literally, we search again while allowing typos and abbreviations. This keeps
//! results precise when the user typed the right thing, and forgiving when they did not.

use data::models::Command;
use std::cmp::Reverse;
use strsim::osa_distance;

// How well a term matches a field
const EXACT_WORD: u32 = 4;
const WORD_PREFIX: u32 = 3;
const SUBSTRING: u32 = 2;
const FUZZY: u32 = 1;

// How important each field is
const NAME_WEIGHT: u32 = 4;
const COMMAND_WEIGHT: u32 = 3;
const TAG_WEIGHT: u32 = 2;
const NOTE_WEIGHT: u32 = 1;

/// The score for matching the contents of a script. This is the lowest possible score and does
/// not depend on how well it matches, since long scripts contain most words.
const SCRIPT_SCORE: u32 = 1;

/// Added when a multi-term query appears verbatim in the name or command
const PHRASE_BONUS: u32 = 10;

/// Returns the commands matching the search, best match first.
///
/// - `text` is matched against the name, command, tag and note
/// - `tag` is matched against the tag only
/// - `keep_order` filters the commands without re-ordering them
///
/// If both `text` and `tag` are provided, a command must match both.
pub(crate) fn search(
    commands: Vec<Command>,
    text: Option<&str>,
    tag: Option<&str>,
    keep_order: bool,
) -> Vec<Command> {
    let text_terms = split_terms(text);
    let tag_terms = split_terms(tag);
    if text_terms.is_empty() && tag_terms.is_empty() {
        return commands;
    }

    let score_all = |fuzzy: bool| -> Vec<(u32, &Command)> {
        commands
            .iter()
            .filter_map(|c| score(c, &text_terms, &tag_terms, fuzzy).map(|s| (s, c)))
            .collect()
    };

    let mut matches = score_all(false);
    if matches.is_empty() {
        matches = score_all(true);
    }
    if !keep_order {
        matches.sort_by_key(|(score, command)| (Reverse(*score), Reverse(command.last_used)));
    }

    matches.into_iter().map(|(_, c)| c.clone()).collect()
}

fn split_terms(query: Option<&str>) -> Vec<String> {
    query
        .unwrap_or_default()
        .split_whitespace()
        .map(str::to_lowercase)
        .collect()
}

/// Returns None if any of the terms do not match
fn score(
    command: &Command,
    text_terms: &[String],
    tag_terms: &[String],
    fuzzy: bool,
) -> Option<u32> {
    let props = &command.internal_command;
    let is_script = props.is_script();
    let name = props.name.as_deref().unwrap_or_default().to_lowercase();
    let text = props.command.to_lowercase();
    let tag = props.tag.as_deref().unwrap_or_default().to_lowercase();
    let note = props.note.as_deref().unwrap_or_default().to_lowercase();

    let mut total = 0;
    for term in text_terms {
        let command_score = if is_script {
            text.contains(term) as u32 * SCRIPT_SCORE
        } else {
            match_quality(term, &text, fuzzy) * COMMAND_WEIGHT
        };
        let best = [
            match_quality(term, &name, fuzzy) * NAME_WEIGHT,
            command_score,
            match_quality(term, &tag, fuzzy) * TAG_WEIGHT,
            match_quality(term, &note, fuzzy) * NOTE_WEIGHT,
        ]
        .into_iter()
        .max()
        .filter(|s| *s > 0)?;
        total += best;
    }
    for term in tag_terms {
        total += Some(match_quality(term, &tag, fuzzy)).filter(|q| *q > 0)? * TAG_WEIGHT;
    }

    let phrase = text_terms.join(" ");
    if text_terms.len() > 1 && (name.contains(&phrase) || !is_script && text.contains(&phrase)) {
        total += PHRASE_BONUS;
    }

    Some(total)
}

/// Returns how well the term matches the field, or 0 if it does not match
fn match_quality(term: &str, field: &str, fuzzy: bool) -> u32 {
    let is_boundary = |c: Option<char>| c.is_none_or(|c| !c.is_alphanumeric());

    let literal = field
        .match_indices(term)
        .map(|(start, _)| {
            let starts_word = is_boundary(field[..start].chars().next_back());
            let ends_word = is_boundary(field[start + term.len()..].chars().next());
            match (starts_word, ends_word) {
                (true, true) => EXACT_WORD,
                (true, false) => WORD_PREFIX,
                _ => SUBSTRING,
            }
        })
        .max()
        .unwrap_or(0);

    if literal == 0 && fuzzy && fuzzy_match(term, field) {
        return FUZZY;
    }
    literal
}

fn fuzzy_match(term: &str, field: &str) -> bool {
    let words = || {
        field
            .split(|c: char| !c.is_alphanumeric())
            .filter(|w| !w.is_empty())
    };

    // Whitespace separated chunks are included to handle terms such as "docker-compsoe"
    words()
        .chain(field.split_whitespace())
        .any(|word| is_typo(term, word))
        || words().any(|word| is_abbreviation(term, word))
}

/// Whether the term is a misspelling of the word, or of the start of the word
fn is_typo(term: &str, word: &str) -> bool {
    let term_len = term.chars().count();
    let max_edits = match term_len {
        0..=3 => return false, // Almost everything is one edit away from a short term
        4..=7 => 1,
        _ => 2,
    };
    let word_start: String = word.chars().take(term_len).collect();

    osa_distance(term, word) <= max_edits || osa_distance(term, &word_start) <= max_edits
}

/// Whether the term is made of letters from the word, in order. ex. "dkr" for "docker"
fn is_abbreviation(term: &str, word: &str) -> bool {
    if term.chars().count() < 2 || term.chars().next() != word.chars().next() {
        return false;
    }
    let mut letters = word.chars();
    term.chars().all(|t| letters.any(|l| l == t))
}

#[cfg(test)]
mod tests {
    use super::*;
    use data::models::InternalCommand;

    fn command(id: i64, command: &str, tag: &str, note: &str) -> Command {
        Command {
            id,
            last_used: 0,
            internal_command: InternalCommand {
                name: None,
                command: command.to_string(),
                tag: Some(tag.to_string()).filter(|t| !t.is_empty()),
                note: Some(note.to_string()).filter(|n| !n.is_empty()),
                favourite: false,
            },
        }
    }

    fn stack() -> Vec<Command> {
        vec![
            command(
                1,
                "docker logs ?{}",
                "docker/logs",
                "Fetch container output",
            ),
            command(2, "docker ps -a", "docker/ps", "List containers"),
            command(3, "kubectl logs ?{@string}", "kubernetes/logs", ""),
            command(4, "git push origin main", "git/push", "Mentions docker"),
            command(5, "psql -h localhost", "postgres", ""),
        ]
    }

    fn ids(text: Option<&str>, tag: Option<&str>) -> Vec<i64> {
        search(stack(), text, tag, false)
            .iter()
            .map(|c| c.id)
            .collect()
    }

    #[test]
    fn test_empty_query_returns_everything_in_order() {
        assert_eq!(ids(None, None), vec![1, 2, 3, 4, 5]);
        assert_eq!(ids(Some("  "), Some("")), vec![1, 2, 3, 4, 5]);
    }

    #[test]
    fn test_all_terms_must_match_in_any_order() {
        assert_eq!(ids(Some("docker logs"), None), vec![1]);
        assert_eq!(ids(Some("logs docker"), None), vec![1]);
        assert_eq!(ids(Some("docker nonsense"), None), Vec::<i64>::new());
    }

    #[test]
    fn test_short_and_case_insensitive_queries() {
        assert_eq!(ids(Some("ps"), None), vec![2, 5]);
        assert_eq!(ids(Some("GIT"), None), vec![4]);
    }

    #[test]
    fn test_searches_tags_and_notes() {
        assert_eq!(ids(Some("kubernetes"), None), vec![3]);
        assert_eq!(ids(Some("output"), None), vec![1]);
    }

    #[test]
    fn test_note_matches_rank_below_command_matches() {
        assert_eq!(ids(Some("docker"), None), vec![1, 2, 4]);
    }

    #[test]
    fn test_text_and_tag_must_both_match() {
        assert_eq!(ids(Some("logs"), Some("kubernetes")), vec![3]);
        assert_eq!(ids(None, Some("docker")), vec![1, 2]);
    }

    #[test]
    fn test_typos_and_abbreviations() {
        assert_eq!(ids(Some("dokcer"), None), vec![1, 2, 4]);
        assert_eq!(ids(Some("dokc"), None), vec![1, 2, 4]);
        assert_eq!(ids(Some("kubectk logs"), None), vec![3]);
        assert_eq!(ids(Some("kctl"), None), vec![3]);
        assert_eq!(ids(Some("zzzz"), None), Vec::<i64>::new());
    }

    #[test]
    fn test_ties_are_broken_by_recent_use() {
        let mut commands = stack();
        commands[1].last_used = 100;
        let results = search(commands, Some("docker"), None, false);
        assert_eq!(results[0].id, 2);
    }

    #[test]
    fn test_keep_order() {
        // "ps" is an exact word in 2 but only a prefix in 5
        let mut commands = stack();
        commands.reverse();
        let results = search(commands, Some("ps"), None, true);
        assert_eq!(results.iter().map(|c| c.id).collect::<Vec<_>>(), vec![5, 2]);
    }

    #[test]
    fn test_names_rank_first_and_scripts_last() {
        let mut commands = stack();
        let mut named = command(6, "./run.sh", "", "");
        named.internal_command.name = Some("Docker cleanup".to_string());
        commands.push(named);
        let script = "#!/bin/bash\ndocker logs web\ndocker ps";
        commands.insert(0, command(7, script, "", ""));

        let ids = |text| -> Vec<i64> {
            let results = search(commands.clone(), Some(text), None, false);
            results.iter().map(|c| c.id).collect()
        };
        assert_eq!(ids("docker"), vec![6, 1, 2, 4, 7]);
        assert_eq!(ids("docker logs"), vec![1, 7]);
        // Typos are matched in names, but not in scripts
        assert_eq!(ids("claenup"), vec![6]);
        assert_eq!(ids("dokcer"), vec![6, 1, 2, 4]);
    }
}
