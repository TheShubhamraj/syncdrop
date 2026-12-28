import Link from "next/link";
import {Layers2} from "lucide-react";
export default function Brand(){return <Link href="/" className="brand"><span className="brandmark"><Layers2 size={22}/></span><span>sync<span className="accent">drop</span><span className="branddot">.</span></span></Link>}
