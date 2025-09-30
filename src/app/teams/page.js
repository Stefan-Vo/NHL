'use client'; // if using client-side fetch

import { useEffect, useState } from 'react';
import Link from 'next/link'

export default function TeamsPage(){




    return(
        <div className="flex gap-4">
        <Link 
            href="/teams/SJS" 
            className="px-4 py-2 rounded-lg  text-black font-semibold hover:bg-blue-700 transition"
        >
            San Jose Sharks
        </Link>
        <Link 
            href="/teams/TOR" 
            className="px-4 py-2 rounded-lg 0 text-black font-semibold hover:bg-blue-700 transition"
        >
            Maple Leafs
        </Link>
        </div>
    )
}