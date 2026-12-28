#!/usr/bin/env python3
"""Build the offline German -> English pack used by the reader.

    pip install simplemma wordfreq
    python3 tools/dictionary/build.py path/to/de-en.txt app/public/dict/de-en.bin

Input is the Ding word list (GPL-2.0-or-later, https://dict.tu-chemnitz.de/),
packaged by Debian/Ubuntu as `trans-de-en`. Extra base forms come from
simplemma (MIT). Ding lists meanings in no useful order, so they are ranked
with English word frequencies from wordfreq; none of its data is shipped.

The output is gzipped UTF-8 with two blocks separated by an empty line. Lines
in each block are sorted by their UTF-8 bytes, so the app can binary-search
the raw buffer without parsing it:

    form    \t lemma[/kind] [\t lemma ...]
    lemma   \t kind | plural | sense ; sense  [\t kind | plural | senses ...]
"""
import gzip
import re
import sys
from collections import defaultdict
from math import log
from pathlib import Path

from simplemma.strategies.dictionaries.dictionary_factory import DefaultDictionaryFactory
from wordfreq import zipf_frequency

MAX_SENSES = 6
WORD = re.compile(r"^[^\W\d_]+(?:-[^\W\d_]+)*$")
TAG = re.compile(r"\{([^}]*)\}")
NOTES = re.compile(r"\{[^}]*\}|\[[^\]]*\]|<[^>]*>|/[^/ ]+/")
PARENS = re.compile(r"\([^()]*\)")
# Placeholders in front of a verb: `(jdm.) etw. sagen`, `sich etw. merken`.
OBJECTS = re.compile(r"^(?:(?:sich|etw\.|jdn\.|jdm\.|jds\.|jd\.)(?:/(?:etw\.|jdn\.|jdm\.))* )+")
FILLER = {"to", "be", "sth", "sb", "a", "an", "the", "of", "sb's", "one's", "oneself"}
PRONOUN = r"(?:ich|du|er|sie|es|wir|ihr|man)"
CONJUGATED = re.compile(
    rf"^{PRONOUN}(?:/{PRONOUN})* (?:(?:ist/war|hat/hatte|bin/war|habe/hatte|haben/hatten|sind/waren) )?(\S+)$")
KINDS = {
    "m": "m", "f": "f", "n": "n", "pl": "pl", "adj": "adj", "adv": "adv", "vi": "v", "vt": "v",
    "vr": "v", "v": "v", "prp": "prep", "conj": "conj", "pron": "pron", "ppron": "pron",
    "art": "art", "num": "num", "interj": "interj", "int": "interj", "pnoun": "name",
}


def split_top(text, sep):
    """Split on `sep`, ignoring separators inside brackets."""
    parts, depth, start = [], 0, 0
    for i, c in enumerate(text):
        if c in "([{":
            depth += 1
        elif c in ")]}":
            depth = max(0, depth - 1)
        elif c == sep and depth == 0:
            parts.append(text[start:i].strip())
            start = i + 1
    parts.append(text[start:].strip())
    return parts


def kind_of(text):
    for tag in TAG.findall(text):
        for t in re.split(r"[;,\s]+", tag):
            if t in KINDS:
                return KINDS[t]
    return ""


def bare(text):
    return " ".join(PARENS.sub(" ", NOTES.sub(" ", text)).split())


def clean_english(text):
    text = " ".join(NOTES.sub(" ", text).split())
    text = re.sub(r"\s+([,;)])", r"\1", text)
    return re.sub(r"[|\t]", " ", text).strip()


def headwords(segment):
    """[(word, kind, position)] for a German segment such as `gehen; treten {vi}`."""
    items = split_top(segment, ";")
    kinds = [kind_of(i) for i in items]
    out = []
    for pos, item in enumerate(items):
        word = OBJECTS.sub("", bare(item))
        # A tag at the end of `a; b; c {vt}` belongs to all of them.
        kind = kinds[pos] or next((k for k in kinds[pos + 1:] if k), "")
        out.append((word if WORD.match(word) else None, kind, pos))
    return out


def parse(path):
    entries = defaultdict(lambda: defaultdict(list))  # lemma -> kind -> [(rank, sense)]
    plurals = {}
    forms = defaultdict(set)
    with open(path, encoding="utf-8") as fh:
        for n, line in enumerate(fh):
            if line.startswith("#") or " :: " not in line:
                continue
            german, english = line.rstrip("\n").split(" :: ", 1)
            de, en = split_top(german, "|"), split_top(english, "|")
            previous = []
            for i, segment in enumerate(de):
                heads = headwords(segment)
                gloss = clean_english(en[i]) if i < len(en) else ""
                main = headwords(de[0])
                verb = main[0][1] == "v"
                if i and verb:
                    # Conjugated forms line up with the infinitives by position.
                    for pos, item in enumerate(split_top(segment, ";")):
                        text = bare(item)
                        match = CONJUGATED.match(text)
                        word = match.group(1) if match else text
                        if pos < len(main) and main[pos][0] and WORD.match(word) and word[0].islower():
                            forms[word].add(main[pos][0])
                    continue
                if i and heads[0][1] == "pl" and previous and previous[0][1] in "mfn":
                    for pos, (word, _, _) in enumerate(heads):
                        if word and pos < len(previous) and previous[pos][0]:
                            forms[word].add(previous[pos][0])
                            plurals.setdefault((previous[pos][0], previous[pos][1]), word)
                    previous = []
                    continue
                previous = heads
                # Later segments are mostly example phrases; keep tagged words only.
                if not gloss or (i and not heads[0][1]):
                    continue
                for word, kind, pos in heads:
                    if word:
                        # `[...]` marks a subject field or register, so a rarer meaning.
                        special = 0.5 * (("[" in split_top(segment, ";")[pos]) + ("[" in en[i]))
                        special += 4 * bool(re.search(r"\[(?:slang|vulg|pej|sl)", segment))
                        entries[word][kind].append((pos + 2 * (i > 0) + special, gloss))
    return entries, plurals, forms


def commonness(sense):
    words = [w for w in re.findall(r"[a-z']+", PARENS.sub("", sense).lower()) if w not in FILLER]
    if not words:
        return zipf_frequency(PARENS.sub("", sense), "en") / 2
    return min(zipf_frequency(w, "en") for w in words) - 0.7 * (len(words) - 1)


def senses(items):
    """Best meanings first: [(score, sense)]."""
    best, count, text = {}, defaultdict(int), {}
    for penalty, gloss in items:
        for order, part in enumerate(split_top(gloss, ";")):
            part = part.strip(" ,.")
            key = re.sub(r"\s+", " ", PARENS.sub("", part)).strip().lower().removeprefix("to ")
            key = re.sub(r"( (sth|sb)\.?(/(sth|sb)\.?)?)+$", "", key)
            if not key or len(part) > 60:
                continue
            score = commonness(part) - 0.6 * penalty - 0.15 * order
            count[key] += 1
            if key not in best or score > best[key]:
                best[key], text[key] = score, part
    ranked = sorted(((best[k] + log(count[k]), text[k]) for k in best), key=lambda x: -x[0])
    return ranked[:MAX_SENSES]


def load_overrides():
    """Hand-checked entries and forms; see the header of overrides.tsv."""
    out, forms = defaultdict(list), {}
    for line in (Path(__file__).parent / "overrides.tsv").read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            lemma, group = line.split("\t")
            if lemma.startswith("="):
                forms[lemma[1:]] = [group]
            else:
                out[lemma].append(group)
    return out, forms


def main(source, target):
    entries, plurals, forms = parse(source)
    for form, lemma in DefaultDictionaryFactory().get_dictionary("de").items():
        if lemma in entries and form != lemma and WORD.match(form):
            forms[form].add(lemma)

    lemma_lines = {}
    for lemma, kinds in entries.items():
        groups = [(kind, senses(items)) for kind, items in kinds.items()]
        groups = sorted((g for g in groups if g[1]), key=lambda g: (g[0] == "", -g[1][0][0]))
        if groups:
            lemma_lines[lemma] = [
                "|".join((kind, plurals.get((lemma, kind), ""), ";".join(s.replace(";", ",") for _, s in found)))
                for kind, found in groups]
    override_lemmas, override_forms = load_overrides()
    lemma_lines.update(override_lemmas)
    form_lines = {f: sorted(l for l in ls if l in lemma_lines and l != f) for f, ls in forms.items()}
    for lemma in override_lemmas:
        form_lines.pop(lemma, None)
    form_lines.update(override_forms)
    for form in override_forms:
        lemma_lines.pop(form, None)

    def block(rows):
        return b"\n".join(sorted("\t".join((k, *v)).encode() for k, v in rows.items() if v))

    data = block(form_lines) + b"\n\n" + block(lemma_lines) + b"\n"
    with open(target, "wb") as fh:
        fh.write(gzip.compress(data, 9, mtime=0))
    print(f"{len(lemma_lines):,} lemmas, {sum(1 for v in form_lines.values() if v):,} forms, "
          f"{len(data) / 1e6:.1f} MB raw, {len(gzip.compress(data, 9)) / 1e6:.1f} MB packed")


if __name__ == "__main__":
    main(*sys.argv[1:3])
