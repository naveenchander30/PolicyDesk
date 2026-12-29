// npm run one-file: writes supabase/policydesk.sql, the whole database for the SQL Editor.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { oneFile } from "./migrations.ts";

writeFileSync(join(import.meta.dirname, "../policydesk.sql"), oneFile());
