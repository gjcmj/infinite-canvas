env.HARBOR_HOST = 'reg-sre.lecloud.com'
env.SOURCE_URL = 'git@legitlab.letv.cn:ucai/canvas.git'

env.DOCKER_CRE_ID = 'docker_secret'
env.GIT_CRE_ID = 'git_secret'

env.NODE_IMAGE = 'reg-sre.lecloud.com/usercenter/node-cn:24'

// 部署目录：请按公司分配给本项目的静态资源目录确认后修改。
env.DEPLOY_DIR = '/letv/mount/infinite-canvas/infinite-canvas-fe'

node {
    stage('拉取代码') {
        echo ">>>>>SOURCE pull start branch==>${BRANCH_NAME}>>>>>"
        dir("${WORKSPACE}") {
            checkout([$class: 'GitSCM',
                branches: [[name: BRANCH_NAME]],
                userRemoteConfigs: [[url: SOURCE_URL, credentialsId: GIT_CRE_ID]],
                extensions: [[$class: 'CloneOption', shallow: true]]
            ])
        }
        echo "<<<<<SOURCE pull end branch==>${BRANCH_NAME}<<<<<"
    }

    stage('代码编译') {
        echo ">>>>>build start branch==>${BRANCH_NAME}>>>>>"
        dir("${WORKSPACE}") {
            withCredentials(bindings: [usernamePassword(credentialsId: DOCKER_CRE_ID, passwordVariable: 'password', usernameVariable: 'username')]) {
                sh "docker login -u ${username} -p ${password} https://${HARBOR_HOST}"
            }

            sh "docker run --rm -v ${WORKSPACE}:/home/node/infinite-canvas -w /home/node/infinite-canvas -u root ${NODE_IMAGE} bash -c 'npm i -g pnpm@12.6.0 && pnpm i --frozen-lockfile --ignore-scripts && VITE_RUNTIME_MODE=cloud pnpm build:web'"
        }
        echo "<<<<<build end<<<<<"
    }

    stage('持久化编译成果') {
        // 防止部署目录配置错误导致误删。
        sh 'test -n "$DEPLOY_DIR" && [ "$DEPLOY_DIR" != "/" ] && [ -d "$DEPLOY_DIR" ]'

        // 保留部署目录中已有的 static 目录（若存在），避免被本次构建清掉。
        sh "rm -rf ${WORKSPACE}/.static-backup && mkdir -p ${WORKSPACE}/.static-backup"
        sh "if [ -d ${DEPLOY_DIR}/static ]; then cp -r ${DEPLOY_DIR}/static/. ${WORKSPACE}/.static-backup/; fi"

        sh "rm -rf ${DEPLOY_DIR}/*"
        sh "cp -rf ${WORKSPACE}/apps/web/dist/* ${DEPLOY_DIR}/"

        sh "if [ -n \"\$(ls -A ${WORKSPACE}/.static-backup 2>/dev/null)\" ]; then mkdir -p ${DEPLOY_DIR}/static && cp -r ${WORKSPACE}/.static-backup/. ${DEPLOY_DIR}/static/; fi"
    }

    stage('清理工作空间') {
        dir("${WORKSPACE}") {
            deleteDir()
        }
    }
}
