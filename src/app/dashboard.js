'use client'; 

import Image from "next/image";
import React from 'react';
import './globals.css'
import { useState } from 'react'
import SearchBar from "./searchBar";
import Submit from "./submit/page";
import { useRouter } from 'next/navigation';
import Link from 'next/link'; // can use this if no need authorization if not use redirect



export default function Dashboard() {
  const router = useRouter();
  

  return (
    <div>
        <nav className = "flex items-center justify-around p-4 gap-6 border-b-1 border-stone-400 bg-stone-200 h-20 w-auto">
            <Link href = "/"> <Image src="/NHLapi.png" width={200} height={200} className="h-30 w-auto" alt="NHLpi LOGO" />  </Link>
            <div className="flex justify-between gap-6"> 
              <Link href="/leaderboards" className="hover:underline">Leaderboards</Link>
              <Link href="/userse" className="hover:underline">Users</Link>
              <Link href="/teams">Teams</Link>
            </div>
            <Link href="/submit" className="hover:underline border-stone-400 border-1 bg-stone-200 text-black px-4 py-2 rounded-full"> Sign Up </Link>
        </nav>
    </div>
  );
}
