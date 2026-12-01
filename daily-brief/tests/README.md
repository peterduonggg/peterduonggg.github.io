# Regression tests

`check_case.py` grades a brief against a test case: script lint, meeting count, lead story, CHECK flags, External/Internal tags and pronunciations.

The company edition keeps real report days here (`cases/<date>/case.json`, `report.txt`, `expected.json`, plus `golden/` runs) with links and passcodes removed. They are not part of the public version because they come from a real executive's calendar. To add your own, save a day's report as `cases/<date>/report.txt`, write the answers you expect in `expected.json`, and run:

```
python3 tests/check_case.py cases/<date>
```
