import test from "node:test";
import assert from "node:assert/strict";
import {validRoom,validFile,validSignature,MAX_FILE,MAX_TOTAL} from "../src/lib/shared.ts";
test("room slug validation",()=>{assert.equal(validRoom("study-group"),true);for(const slug of ["api","ab","ABC","../x","x/y","a b","a".repeat(81)])assert.equal(validRoom(slug),false)});
test("file types and exact boundaries",()=>{assert.equal(validFile("notes.pdf","application/pdf",MAX_FILE),true);assert.equal(validFile("notes.pdf","application/pdf",MAX_FILE+1),false);assert.equal(validFile("notes.pdf","application/pdf",0),false);assert.equal(validFile("app.exe","application/octet-stream",100),false);assert.equal(MAX_TOTAL,26214400)});
test("file signature checks",()=>{assert(validSignature(new TextEncoder().encode("%PDF-1.7"),"application/pdf"));assert(!validSignature(new TextEncoder().encode("not a pdf"),"application/pdf"));assert(validSignature(Uint8Array.from([137,80,78,71,13,10,26,10]),"image/png"));assert(!validSignature(Uint8Array.from([137,80,78]),"image/png"));assert(validSignature(Uint8Array.from([255,216,255]),"image/jpeg"));assert(validSignature(new TextEncoder().encode("RIFF0000WEBP"),"image/webp"))});
