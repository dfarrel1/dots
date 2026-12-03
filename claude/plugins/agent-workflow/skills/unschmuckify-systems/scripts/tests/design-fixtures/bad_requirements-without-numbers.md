# Image resizer

The resizer makes thumbnails for uploaded photos.

## Requirements

- Fast.
- Reliable.
- Handles high traffic.

## Design

A worker reads new uploads from the bucket, resizes each one with the image library, and writes the thumbnail
next to the original.
