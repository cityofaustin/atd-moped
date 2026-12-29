-- This fails while any project file still has this type, so those records aren't orphaned
DELETE FROM moped_file_types WHERE slug = 'photo';
