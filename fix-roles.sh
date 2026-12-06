#!/bin/bash

# Fix HireFlow AI Role References - Convert 4-role to 2-role system
# This script automatically updates all role references to use only ADMIN and USER

cd "$(dirname "$0")/server/src"

echo "🔧 Fixing role references in HireFlow AI..."

# Fix route files - replace requireRole with old roles to ADMIN only
find . -name "*.routes.ts" -type f ! -path "*/node_modules/*" -exec sed -i '' \
  -e "s/requireRole('ADMIN', 'RECRUITER')/requireRole('ADMIN')/g" \
  -e "s/requireRole('ADMIN', 'RECRUITING')/requireRole('ADMIN')/g" \
  -e "s/requireRole('ADMIN', 'HIRING_MANAGER')/requireRole('ADMIN')/g" \
  -e "s/requireRole('RECRUITER')/requireRole('ADMIN')/g" \
  -e "s/requireRole('HIRING_MANAGER')/requireRole('ADMIN')/g" \
  -e "s/requireRole('ADMIN', 'RECRUITER', 'HIRING_MANAGER')/requireRole('ADMIN')/g" \
  -e "s/requireRole('ADMIN', 'RECRUITER', 'HIRING_MANAGER', 'VIEWER')/requireRole('ADMIN')/g" \
  {} \;

# Fix service files - replace role comparison checks
find . -name "*.service.ts" -type f ! -path "*/node_modules/*" -exec sed -i '' \
  -e "s/auth\.role === 'HIRING_MANAGER'/auth.role === 'ADMIN'/g" \
  -e "s/auth\.role === 'RECRUITER'/auth.role === 'ADMIN'/g" \
  -e "s/role === 'HIRING_MANAGER'/role === 'ADMIN'/g" \
  -e "s/role === 'RECRUITER'/role === 'ADMIN'/g" \
  {} \;

# Fix toolRegistry.ts - this file has the most occurrences
if [ -f "./modules/ai-agent/toolRegistry.ts" ]; then
  sed -i '' \
    -e "s/auth\.role === 'HIRING_MANAGER'/auth.role === 'ADMIN'/g" \
    -e "s/'RECRUITER', 'HIRING_MANAGER', 'VIEWER'/'ADMIN'/g" \
    -e "s/'RECRUITER', 'HIRING_MANAGER'/'ADMIN'/g" \
    -e "s/'ADMIN', 'RECRUITER', 'HIRING_MANAGER'/'ADMIN'/g" \
    -e "s/allowedRoles: \['RECRUITER'\]/allowedRoles: ['ADMIN']/g" \
    -e "s/allowedRoles: \['ADMIN', 'RECRUITER'\]/allowedRoles: ['ADMIN']/g" \
    -e "s/allowedRoles: \['ADMIN', 'RECRUITER', 'HIRING_MANAGER'\]/allowedRoles: ['ADMIN']/g" \
    -e "s/allowedRoles: \['ADMIN', 'RECRUITER', 'HIRING_MANAGER', 'VIEWER'\]/allowedRoles: ['ADMIN']/g" \
    "./modules/ai-agent/toolRegistry.ts"
fi

echo "✅ Role references fixed!"
echo "📝 Running TypeScript check..."

cd /Users/santoshpatel/Desktop/Hireflow
npm run typecheck 2>&1 | grep "error TS" | wc -l | xargs echo "Remaining TypeScript errors:"
