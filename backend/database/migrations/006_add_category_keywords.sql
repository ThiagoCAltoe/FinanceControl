-- Migration: Add keywords column to categories for auto-categorization
ALTER TABLE categories ADD COLUMN IF NOT EXISTS keywords TEXT[] DEFAULT '{}';
