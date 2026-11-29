// Tests that a mutating command never deletes a record whose name does not
// match its file, and never deletes a file this process did not read.
//
// Records are written to <name>.yaml and any loaded file no item names is
// removed as an orphan. A record with no name: or with a name that differs
// from its file name (a copied file whose name was not edited) used to be
// written under the other name, or not at all, and its own file removed.
package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSaveRefusesMissingOrMismatchedNameAndKeepsTheFiles(t *testing.T) {
	repo, restore := fakeRepo(t)
	defer restore()

	noName := writeTrackFile(t, repo, "handwritten", "owner: bob\nstatus: active\nnotes: no name key\n")
	copied := writeTrackFile(t, repo, "copy-of-original", "name: original\nowner: bob\nstatus: active\n")
	orig := writeTrackFile(t, repo, "original", "name: original\nowner: bob\nstatus: active\n")

	tr, dir, err := load()
	if err != nil {
		t.Fatalf("load() must tolerate a mismatched record, got: %v", err)
	}
	for _, it := range tr.Tracks {
		if it.Name != "original" {
			t.Errorf("only the matching record should load, got %q", it.Name)
		}
	}
	tr.Tracks = append(tr.Tracks, Track{Name: "newtrack", Owner: "a", Status: "active"})

	err = save(tr, dir)
	if err == nil {
		t.Fatal("save() must refuse while a record's name is missing or mismatched")
	}
	for _, want := range []string{"handwritten.yaml", "copy-of-original.yaml", "does not match", "no name"} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("refusal missing %q; got:\n%s", want, err)
		}
	}
	for _, fp := range []string{noName, copied, orig} {
		if _, serr := os.Stat(fp); serr != nil {
			t.Errorf("%s was removed: %v", filepath.Base(fp), serr)
		}
	}
}

func TestSaveNeverDeletesAFileItDidNotLoad(t *testing.T) {
	repo, restore := fakeRepo(t)
	defer restore()

	writeTrackFile(t, repo, "mine", "name: mine\nowner: a\nstatus: active\n")
	tr, dir, err := load()
	if err != nil {
		t.Fatal(err)
	}
	// Another process writes a record after this one loaded.
	late := writeTrackFile(t, repo, "late", "name: late\nowner: b\nstatus: active\n")

	if err := save(tr, dir); err != nil {
		t.Fatalf("save: %v", err)
	}
	if _, serr := os.Stat(late); serr != nil {
		t.Fatalf("a record written after load was garbage-collected: %v", serr)
	}

	// A record this process loaded and then removed is still deleted.
	tr, dir, err = load()
	if err != nil {
		t.Fatal(err)
	}
	var keep []Track
	for _, it := range tr.Tracks {
		if it.Name != "mine" {
			keep = append(keep, it)
		}
	}
	tr.Tracks = keep
	if err := save(tr, dir); err != nil {
		t.Fatalf("save: %v", err)
	}
	if _, serr := os.Stat(filepath.Join(filepath.Dir(late), "mine.yaml")); !os.IsNotExist(serr) {
		t.Fatalf("a loaded-then-removed record should be deleted, stat err = %v", serr)
	}
}

func TestSaveRefusesAnEmptyName(t *testing.T) {
	_, restore := fakeRepo(t)
	defer restore()
	tr, dir, err := load()
	if err != nil {
		t.Fatal(err)
	}
	tr.Tracks = append(tr.Tracks, Track{Owner: "a"})
	if err := save(tr, dir); err == nil || !strings.Contains(err.Error(), "empty name") {
		t.Fatalf("save() must refuse an item with an empty name, got %v", err)
	}
}

func TestWriteLeavesNoTempFiles(t *testing.T) {
	repo, restore := fakeRepo(t)
	defer restore()
	tr, dir, err := load()
	if err != nil {
		t.Fatal(err)
	}
	tr.Tracks = append(tr.Tracks, Track{Name: "t1", Owner: "a", Status: "active"})
	if err := save(tr, dir); err != nil {
		t.Fatal(err)
	}
	entries, _ := os.ReadDir(filepath.Join(repo, "docs", "project", "active-work", "tracks"))
	for _, e := range entries {
		if strings.Contains(e.Name(), ".tmp-") {
			t.Errorf("temp file left behind: %s", e.Name())
		}
	}
}
