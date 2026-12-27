declare -a arr=("createEvent" "updateEvent" "createItems" "getEvent" "getEvents" "getList" "getLists" "createUser" "getUsers" "claimItems" "unclaimItem" "deleteItem" "shareList" "publishList")
for item in "${arr[@]}"; do
    echo "$item"
    lambdaPath="./src/${item}"
    echo "$lambdaPath"
    pushd $lambdaPath
    npm run build
    popd
done
