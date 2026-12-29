use regex::Regex;
use std::sync::LazyLock;

/// Matches parameters and backtick spans. A span which wraps a single word is captured
/// as `word`. Spaces are allowed within the braces, ex. `HEAD@{2 days ago}`
static TOKEN_REGEX: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"`(?P<word>(?:@\{[^}`]*\}|[^`\s])*)`|`[^`]*`|@\{[^}]*\}").unwrap()
});

static PARAMETER_REGEX: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"@\{[^}]*\}").unwrap());

#[derive(Debug, PartialEq)]
pub(crate) enum Token<'a> {
    Text(&'a str),
    /// Text which looks like a parameter but is used as is. Excludes the backticks
    Escaped(&'a str),
    /// Includes the surrounding `@{}`
    Parameter(&'a str),
}

/// Splits a command into parameters and the text around them.
///
/// Wrapping a word in backticks escapes the parameters in it, ex. "`HEAD@{1}`". All other
/// backticks are left alone since they are command substitutions in the shell, ex.
/// "`cat @{file}`"
pub(crate) fn tokenize(command: &str) -> Vec<Token<'_>> {
    let mut tokens = Vec::new();
    let mut last_end = 0;

    for caps in TOKEN_REGEX.captures_iter(command) {
        let mat = caps.get(0).unwrap();
        push_text(&mut tokens, &command[last_end..mat.start()]);
        last_end = mat.end();

        match caps.name("word") {
            Some(word) if PARAMETER_REGEX.is_match(word.as_str()) => {
                tokens.push(Token::Escaped(word.as_str()))
            }
            _ => push_parameters(&mut tokens, mat.as_str()),
        }
    }
    push_text(&mut tokens, &command[last_end..]);

    tokens
}

fn push_parameters<'a>(tokens: &mut Vec<Token<'a>>, text: &'a str) {
    let mut last_end = 0;
    for mat in PARAMETER_REGEX.find_iter(text) {
        push_text(tokens, &text[last_end..mat.start()]);
        tokens.push(Token::Parameter(mat.as_str()));
        last_end = mat.end();
    }
    push_text(tokens, &text[last_end..]);
}

fn push_text<'a>(tokens: &mut Vec<Token<'a>>, text: &'a str) {
    if !text.is_empty() {
        tokens.push(Token::Text(text));
    }
}

#[cfg(test)]
mod tests {
    use super::{Token::*, *};

    #[test]
    fn test_parameters() {
        assert_eq!(tokenize(""), vec![]);
        assert_eq!(tokenize("ls @ {}"), vec![Text("ls @ {}")]);
        assert_eq!(
            tokenize("a @{}@{int} b"),
            vec![
                Text("a "),
                Parameter("@{}"),
                Parameter("@{int}"),
                Text(" b")
            ]
        );
    }

    #[test]
    fn test_escaped() {
        assert_eq!(
            tokenize("git diff `HEAD@{1}` @{main}"),
            vec![
                Text("git diff "),
                Escaped("HEAD@{1}"),
                Text(" "),
                Parameter("@{main}")
            ]
        );
        assert_eq!(tokenize("HEAD`@{1}`"), vec![Text("HEAD"), Escaped("@{1}")]);
        assert_eq!(
            tokenize("`HEAD@{2 days ago}`"),
            vec![Escaped("HEAD@{2 days ago}")]
        );
        assert_eq!(tokenize("`@{1}..@{u}`"), vec![Escaped("@{1}..@{u}")]);
    }

    #[test]
    fn test_command_substitution_is_not_escaped() {
        assert_eq!(
            tokenize("echo `cat @{file}`"),
            vec![
                Text("echo "),
                Text("`cat "),
                Parameter("@{file}"),
                Text("`")
            ]
        );
        assert_eq!(
            tokenize("`date`-@{x}-`date`"),
            vec![
                Text("`date`"),
                Text("-"),
                Parameter("@{x}"),
                Text("-"),
                Text("`date`")
            ]
        );
        // Unpaired backtick
        assert_eq!(tokenize("a` @{x}"), vec![Text("a` "), Parameter("@{x}")]);
    }
}
