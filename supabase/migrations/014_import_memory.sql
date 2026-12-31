-- PolicyDesk: files with the same headings are read the same way
--
-- Every agent has a spreadsheet of their own. What they said about its columns once is kept with the import, so
-- that the next file with the same headings needs no answers.

begin;

-- One entry for each sheet: its headings, what it holds and which column is what. No rows of the file.
alter table public.imports add column if not exists layouts jsonb not null default '[]';

alter table public.imports drop constraint if exists imports_layouts_is_list;
alter table public.imports add constraint imports_layouts_is_list check (jsonb_typeof(layouts) = 'array');

commit;
