//! Prints what Studio finds in a bundle, for a terminal or a CI job.
//!
//! `scripts/okf-validate.mjs` runs this program.

use okf_core::timestamp::Timestamp;
use okf_core::{read_bundle, Bundle, IssueLevel};
use std::path::Path;
use std::process::ExitCode;

const USAGE: &str = "\
Usage: okf-validate [BUNDLE] [--strict] [--json]

Checks an Open Knowledge Format bundle. BUNDLE is its root directory, and the
default is the current one.

  --strict  Fail on warnings and on orphans too. An orphan is a concept without
            a link to or from another concept.
  --json    Print the findings as JSON.

Exit status: 0 when the check passes, 1 when it fails, 2 for a usage problem.";

fn main() -> ExitCode {
    let mut root = None;
    let (mut strict, mut json) = (false, false);
    for argument in std::env::args().skip(1) {
        match argument.as_str() {
            "--strict" => strict = true,
            "--json" => json = true,
            "--help" => {
                println!("{USAGE}");
                return ExitCode::SUCCESS;
            }
            path if !path.starts_with('-') && root.is_none() => root = Some(argument),
            _ => {
                eprintln!("{USAGE}");
                return ExitCode::from(2);
            }
        }
    }
    let root = root.unwrap_or_else(|| ".".to_owned());
    if !Path::new(&root).is_dir() {
        eprintln!("{root} is not a directory.");
        return ExitCode::from(2);
    }

    let bundle = read_bundle(Path::new(&root));
    let orphans = orphans(&bundle);
    if json {
        println!(
            "{:#}",
            serde_json::json!({ "issues": bundle.issues, "orphans": orphans })
        );
    } else {
        print_report(&bundle, &orphans);
    }

    let errors = count(&bundle, IssueLevel::Error);
    let failed = errors > 0 || strict && !(bundle.issues.is_empty() && orphans.is_empty());
    ExitCode::from(u8::from(failed))
}

fn orphans(bundle: &Bundle) -> Vec<&str> {
    let concepts = &bundle.concepts;
    concepts
        .iter()
        .filter(|concept| concepts.len() > 1 && concept.degree == 0)
        .map(|concept| concept.id.as_str())
        .collect()
}

fn count(bundle: &Bundle, level: IssueLevel) -> usize {
    bundle
        .issues
        .iter()
        .filter(|issue| issue.level == level)
        .count()
}

fn print_report(bundle: &Bundle, orphans: &[&str]) {
    for issue in &bundle.issues {
        let level = match issue.level {
            IssueLevel::Error => "error",
            IssueLevel::Warning => "warning",
        };
        println!("{level}  {}  {}", issue.path, issue.message);
    }
    for id in orphans {
        println!("orphan  {id}.md  No concept links here, and this one links to no other concept.");
    }

    let now = Timestamp::now();
    let stale = bundle.concepts.iter().filter(|c| c.is_stale(now)).count();
    let errors = count(bundle, IssueLevel::Error);
    println!(
        "{} concepts, {errors} errors, {} warnings, {} orphans, {stale} past stale_after.",
        bundle.concepts.len(),
        count(bundle, IssueLevel::Warning),
        orphans.len(),
    );
    println!(
        "The bundle {} (declared version: {}).",
        if errors == 0 {
            "conforms to OKF"
        } else {
            "does not conform to OKF"
        },
        bundle.okf_version.as_deref().unwrap_or("none"),
    );
}
