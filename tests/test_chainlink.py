"""A chain card's link (splinelink/chainlink.py, docs/chain-link.md) against the
shared test vectors that web/src/pipeline/chainlink.test.ts reads too."""
import json
from dataclasses import replace
from types import SimpleNamespace

import numpy as np
import pytest

from splinelink.camera import look_at_plane
from splinelink.chain import ChainSpec, at_pitch, default_chain_path, load_chain_spec
from splinelink.chainlink import (
    ALPHABET,
    ChainLink,
    ChainLinkError,
    apply_link,
    card_svg,
    check_character,
    check_ok,
    fmt_mm,
    link_url,
    link_value,
    parse_link,
    preset_specs,
    qr_matrix,
)
from splinelink.pipeline import compare_to_truth, measure
from splinelink.synthetic import render_snap_photo, s_curve_pins
from tests.conftest import REPO

VECTORS = json.loads((REPO / "web" / "src" / "pipeline" / "chainlink-vectors.json").read_text(encoding="utf-8"))
PRESETS = {name: SimpleNamespace(**v) for name, v in VECTORS["presets"].items()}


# The shipped chains a printed card can name, as designed. Add a preset here once cards name it.
CARDED = {
    "snap": ChainSpec(pitch_mm=13.0, half_width_mm=4.39, n_pins=13, contact="round",
                      fiducial="ring", fiducial_mm=8.79, ring_inner_mm=7.07,
                      fiducial_shade="light", gray_channel="luma"),
    "oring": ChainSpec(pitch_mm=10.0, half_width_mm=4.0, n_pins=13, contact="edge",
                       fiducial="dot", fiducial_mm=5.0, ring_inner_mm=0.0,
                       fiducial_shade="light", gray_channel="luma"),
}


@pytest.mark.parametrize("name", CARDED)
def test_a_carded_preset_is_never_changed_in_place(name):
    """A preset named on a printed card is never changed in place (D30)."""
    carded, real = CARDED[name], preset_specs()[name]
    # max_bend_deg is left out: it limits the reading software, not the chain, and tuning it helps printed cards too.
    assert replace(real, max_bend_deg=carded.max_bend_deg) == carded, (
        f'Printed cards name the preset "{name}" and would now be measured as another chain. Put its file in data/ back '
        "and give the revised design a new preset name (data/chain-<name>.yaml; docs/chain-link.md)."
    )
    p = PRESETS[name]                                   # the vectors' copy, which the port's test reads
    assert (p.pitch_mm, p.half_width_mm, p.n_pins) == (carded.pitch_mm, carded.half_width_mm, carded.n_pins)


@pytest.mark.parametrize("case", VECTORS["check_characters"], ids=lambda c: c["text"] or "empty")
def test_check_characters(case):
    alphabet = case.get("alphabet", ALPHABET)
    assert check_character(case["text"], alphabet) == case["k"]
    assert check_ok(case["text"], case["k"], alphabet)


@pytest.mark.parametrize("case", VECTORS["good"], ids=lambda c: c["link"][-40:])
def test_good_links(case):
    assert parse_link(case["link"], PRESETS).to_json() == case["parsed"]


@pytest.mark.parametrize("case", VECTORS["bad"], ids=lambda c: c["error"] + ":" + c["link"][-30:])
def test_bad_links(case):
    with pytest.raises(ChainLinkError) as err:
        parse_link(case["link"], PRESETS)
    assert (err.value.code, str(err.value)) == (case["error"], case["message"])
    assert isinstance(err.value, ValueError)            # shown to the person as is


def test_vectors_cover_the_cases_the_spec_lists():
    codes = {c["error"] for c in VECTORS["bad"]}
    assert {"check", "pitch", "version", "cut_short", "unknown_field"} <= codes
    assert len(VECTORS["good"]) >= 10


@pytest.mark.parametrize("case", VECTORS["build"], ids=lambda c: c["value"])
def test_build(case):
    assert link_value(ChainLink(**case["fields"]), PRESETS) == case["value"]
    assert parse_link(case["value"], PRESETS).base == case["fields"]["base"]


@pytest.mark.parametrize("case", VECTORS["build_bad"], ids=lambda c: c["error"])
def test_build_refuses(case):
    with pytest.raises(ChainLinkError) as err:
        link_value(ChainLink(**case["fields"]), PRESETS)
    assert (err.value.code, str(err.value)) == (case["error"], case["message"])


def test_check_catches_one_changed_character_and_swaps_but_0_z():
    body = "1;base=snap;p=12.987;d=8.78"
    k = check_character(body)
    changed = [body[:i] + r + body[i + 1:] for i, c in enumerate(body) if c in ALPHABET for r in ALPHABET if r != c]
    assert len(changed) == 19 * 35 and not any(check_ok(t, k) for t in changed)
    n = 36
    f = lambda x: (2 * x) // n + (2 * x) % n             # a code doubled, its digits summed
    missed = [ALPHABET[a] + ALPHABET[b] for a in range(n) for b in range(a + 1, n) if (f(a) + b - f(b) - a) % n == 0]
    assert missed == ["0z"]
    assert not check_ok(body.replace("12.987", "12.978"), k)


def test_numbers_are_written_as_the_port_writes_them():
    assert [fmt_mm(x) for x in (13, 12.987, 12.9875, 4.39, 0.0004, 3.951)] == ["13", "12.987", "12.988", "4.39", "0", "3.951"]


def test_every_pin_diameter_comes_back_as_it_was_written():
    """The link gives the whole pin diameter and the code keeps half of it: halving and doubling change no link."""
    wide = {"any": SimpleNamespace(pitch_mm=13.0, half_width_mm=0.0)}
    for thousandths in range(0, 40_001):                # past the widest a card can give (38.632, a snap chain at 400%)
        d = thousandths / 1000
        wide["any"].half_width_mm = d / 2               # a preset that allows it
        value = link_value(ChainLink("any", 13.0, d / 2), wide)
        assert f";d={fmt_mm(d)};" in value
        link = parse_link(value, wide)
        assert 2 * link.half_width_mm == d and link_value(link, wide) == value


def test_url_and_apply():
    url = link_url(ChainLink("snap", 12.987, 4.39), PRESETS)
    assert url == "https://splinelink.com/phone/#cal=1;base=snap;p=12.987;d=8.78;k=e"
    assert parse_link(url, PRESETS) == ChainLink("snap", 12.987, 4.39)
    assert link_url(ChainLink("snap", 13.0), PRESETS, "https://example.org/phone/#pair=x") == \
        "https://example.org/phone/#cal=1;base=snap;p=13;k=1"
    snap = load_chain_spec(default_chain_path())
    assert apply_link(snap, ChainLink("snap", 12.9)) == replace(snap, pitch_mm=12.9)
    assert apply_link(snap, ChainLink("snap", 13.1, 4.2, "dark", "b", 20)) == \
        replace(snap, pitch_mm=13.1, half_width_mm=4.2, fiducial_shade="dark", gray_channel="b", n_pins=20)


def test_a_chain_at_another_scale_is_all_of_that_scale():
    snap = load_chain_spec(default_chain_path())
    double = apply_link(snap, ChainLink("snap", 26.0))
    assert (double.half_width_mm, double.fiducial_mm, double.ring_inner_mm) == pytest.approx((8.78, 17.58, 14.14))
    assert apply_link(snap, ChainLink("snap", 26.0, 8.9)).half_width_mm == 8.9
    assert at_pitch(snap, 13.26) == replace(snap, pitch_mm=13.26)         # within 2%: the print's own error


def test_a_chain_at_another_scale_is_measured():
    """A chain k times as large, photographed from k times as far, makes the same photo, so one render stands for every scale."""
    snap = load_chain_spec(default_chain_path())
    pins = s_curve_pins(snap)
    cam = look_at_plane(1450.0, (2000, 1500), 230.0, tilt_deg=20.0, tilt_direction_deg=35.0, roll_deg=10.0)
    img = render_snap_photo(pins, snap, cam)
    worst = []
    for k in (1.0, 0.25, 0.5, 2.0, 4.0):
        m = measure(img, apply_link(snap, ChainLink("snap", 13.0 * k)), 1450.0)
        assert (len(m.pins_mm), m.warnings) == (13, []), k
        worst.append(compare_to_truth(m.pins_mm, pins * k)["max_error_mm"] / k)
    assert worst == pytest.approx([worst[0]] * 5, abs=1e-3) and worst[0] < 0.05


def test_card_qr_code_decodes_to_the_link():
    import cv2
    url = link_url(ChainLink("snap", 12.987, 4.39, "dark", "b"), PRESETS)
    m = np.array(qr_matrix(url), dtype=bool)
    image = np.pad(np.where(m, 0, 255).astype(np.uint8), 4, constant_values=255)
    image = np.kron(image, np.ones((8, 8), np.uint8))
    assert cv2.QRCodeDetector().detectAndDecode(image)[0] == url
    svg = card_svg(parse_link(url, PRESETS), url, PRESETS)
    assert svg.count("<rect") == 1 + int(m.sum())       # the card's outline and every dark module
    assert 'width="85.6mm"' in svg and "pitch 12.987 mm" in svg and "pin diameter 8.78 mm" in svg
    assert "cal=1;base=snap;p=12.987;d=8.78;shade=dark;ch=b;k=" in svg
