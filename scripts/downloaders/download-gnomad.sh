#!/usr/bin/env bash
# GENOM: gnomad is off (size (hundreds of GB), later). See README "Annotation sources". Enabling it in GENOM_DB_SOURCES fails the build on purpose.
echo "    [FAIL] gnomad: source disabled (size (hundreds of GB), later)" >&2
exit 1
