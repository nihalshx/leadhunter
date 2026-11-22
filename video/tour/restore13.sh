#!/bin/sh
# Put the clean 1.3 demo data back (before a recording take).
cd "$(dirname "$0")"
rm -f profile/NextLead/nextlead.db-wal profile/NextLead/nextlead.db-shm
cp base13.db profile/NextLead/nextlead.db
